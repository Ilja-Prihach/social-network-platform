export const MAX_VOICE_MS = 300_000;
export const MAX_VOICE_BYTES = 20 * 1024 * 1024;
export const VOICE_MIMES = ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
export type VoicePhase = 'idle' | 'requesting' | 'recording' | 'paused' | 'stopping' | 'preview';
export interface VoiceDraft { file: File; waveform: number[]; durationMs: number }
export interface VoiceState {
  phase: VoicePhase; elapsed: number; file: File | null; url: string | null;
  waveform: number[]; error: 'unsupported' | 'microphone' | 'recording' | 'size' | null;
}
const empty = (): VoiceState => ({ phase: 'idle', elapsed: 0, file: null, url: null, waveform: [], error: null });
export function compressWaveform(levels: number[]): number[] {
  const maximum = Math.max(0, ...levels);
  return Array.from({length:64}, (_,i) => {
    const from = Math.floor(i * levels.length / 64), to = Math.max(from + 1, Math.floor((i + 1) * levels.length / 64));
    const peak = Math.max(0, ...levels.slice(from,to));
    return maximum ? Math.round(Math.sqrt(peak / maximum) * 1000) : 0;
  });
}
export interface VoiceMeter { sample: () => number; close: () => void }
export interface RecordingPorts {
  getStream: () => Promise<MediaStream>;
  create: (stream: MediaStream, mime: string) => MediaRecorder;
  supports: (mime: string) => boolean;
  now: () => number;
  measure?: (stream: MediaStream) => VoiceMeter | undefined;
}
export class VoiceRecording {
  state = empty();
  private epoch = 0;
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private meter?: VoiceMeter;
  private timer?: ReturnType<typeof setInterval>;
  private chunks: Blob[] = [];
  private levels: number[] = [];
  private activeMs = 0;
  private started = 0;
  private pendingStop?: Promise<VoiceDraft | null>;
  private finish?: (result: VoiceDraft | null) => void;
  private readonly emit: (state: VoiceState) => void;
  private readonly ports: RecordingPorts;
  constructor(emit: (state: VoiceState) => void, ports: RecordingPorts) { this.emit = emit; this.ports = ports; }
  private update(patch: Partial<VoiceState>) { this.state = {...this.state,...patch}; this.emit(this.state); }
  private elapsed() { return Math.min(MAX_VOICE_MS, this.activeMs + (this.state.phase === 'recording' ? Math.max(0,this.ports.now() - this.started) : 0)); }
  private release() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop()); this.stream = undefined;
    this.meter?.close(); this.meter = undefined;
  }
  private dropPreview() { if (this.state.url) URL.revokeObjectURL(this.state.url); }
  cancel(notify = true) {
    this.epoch++;
    const recorder = this.recorder; this.recorder = undefined;
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* Already stopped by the device. */ }
    this.release(); this.dropPreview(); this.finish?.(null); this.finish = undefined; this.pendingStop = undefined;
    this.chunks = []; this.levels = []; this.activeMs = 0;
    this.state = empty(); if (notify) this.emit(this.state);
  }
  private preview(phase: 'paused' | 'preview'): VoiceDraft | null {
    const mime = this.recorder?.mimeType || 'audio/webm;codecs=opus';
    const blob = new Blob(this.chunks, {type:mime});
    if (!blob.size) return null;
    const extension = mime.startsWith('audio/webm') ? 'weba' : 'm4a';
    const file = new File([blob], `voice-${crypto.randomUUID()}.${extension}`, {type:mime});
    const waveform = compressWaveform(this.levels);
    this.dropPreview();
    this.update({phase,file,waveform,url:URL.createObjectURL(blob)});
    return {file,waveform,durationMs:this.state.elapsed};
  }
  pause() {
    if (this.state.phase !== 'recording') return;
    this.activeMs = this.elapsed();
    try {
      this.recorder?.pause();
      this.stream?.getAudioTracks().forEach((track) => { track.enabled = false; });
      this.update({phase:'paused',elapsed:this.activeMs});
      this.recorder?.requestData();
    } catch { this.cancel(); this.update({error:'recording'}); }
  }
  resume() {
    if (this.state.phase !== 'paused' || this.activeMs >= MAX_VOICE_MS) return;
    try {
      this.dropPreview();
      this.stream?.getAudioTracks().forEach((track) => { track.enabled = true; });
      this.recorder?.resume(); this.started = this.ports.now();
      this.update({phase:'recording',file:null,url:null});
    } catch { this.cancel(); this.update({error:'recording'}); }
  }
  stop(): Promise<VoiceDraft | null> {
    if (this.pendingStop) return this.pendingStop;
    if (this.state.phase === 'preview' && this.state.file) return Promise.resolve({file:this.state.file,waveform:this.state.waveform,durationMs:this.state.elapsed});
    if (!['recording','paused'].includes(this.state.phase)) return Promise.resolve(null);
    this.activeMs = this.elapsed(); this.update({phase:'stopping',elapsed:this.activeMs});
    this.pendingStop = new Promise((resolve) => { this.finish = resolve; });
    try { this.recorder?.stop(); } catch { this.cancel(); this.update({error:'recording'}); }
    this.release();
    return this.pendingStop ?? Promise.resolve(null);
  }
  async start() {
    this.cancel(); const epoch = this.epoch;
    const mime = VOICE_MIMES.find((type) => this.ports.supports(type));
    if (!mime) { this.update({error:'unsupported'}); return; }
    this.update({phase:'requesting'});
    try {
      const stream = await this.ports.getStream();
      if (epoch !== this.epoch) { stream.getTracks().forEach((track) => track.stop()); return; }
      this.stream = stream;
      const recorder = this.ports.create(stream,mime); this.recorder = recorder;
      this.meter = this.ports.measure?.(stream);
      let bytes = 0;
      recorder.ondataavailable = (event) => {
        if (epoch !== this.epoch || !event.data.size) return;
        bytes += event.data.size;
        if (bytes > MAX_VOICE_BYTES) { this.cancel(); this.update({error:'size'}); return; }
        this.chunks.push(event.data);
        if (this.state.phase === 'paused') this.preview('paused');
      };
      recorder.onerror = () => { if (epoch === this.epoch) { this.cancel(); this.update({error:'recording'}); } };
      recorder.onstop = () => {
        if (epoch !== this.epoch) return;
        this.release(); const result = this.preview('preview');
        this.finish?.(result); this.finish = undefined;
        if (!result) { this.cancel(); this.update({error:'recording'}); }
      };
      this.started = this.ports.now(); recorder.start(1000);
      this.update({phase:'recording',elapsed:0});
      this.timer = setInterval(() => {
        if (epoch !== this.epoch || this.state.phase !== 'recording') return;
        const level = this.meter?.sample() ?? 0;
        this.levels.push(Number.isFinite(level) ? Math.min(1,Math.max(0,level)) : 0);
        this.update({elapsed:this.elapsed(),waveform:compressWaveform(this.levels)});
        if (this.state.elapsed >= MAX_VOICE_MS) void this.stop();
      },100);
    } catch { if (epoch === this.epoch) { this.cancel(); this.update({error:'microphone'}); } }
  }
}
