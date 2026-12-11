export const MAX_VOICE_MS = 300_000;
export const MAX_VOICE_BYTES = 20 * 1024 * 1024;
export const VOICE_MIMES = ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
export type VoicePhase = 'idle' | 'requesting' | 'recording' | 'stopping' | 'preview';
export interface VoiceState {
  phase: VoicePhase;
  elapsed: number;
  file: File | null;
  url: string | null;
  error: 'unsupported' | 'microphone' | 'recording' | 'size' | null;
}
const empty = (): VoiceState => ({ phase: 'idle', elapsed: 0, file: null, url: null, error: null });
export interface RecordingPorts {
  getStream: () => Promise<MediaStream>;
  create: (stream: MediaStream, mime: string) => MediaRecorder;
  supports: (mime: string) => boolean;
  now: () => number;
}
export class VoiceRecording {
  state = empty();
  private epoch = 0;
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private timer?: ReturnType<typeof setInterval>;
  private readonly emit: (state: VoiceState) => void;
  private readonly ports: RecordingPorts;
  constructor(emit: (state: VoiceState) => void, ports: RecordingPorts) { this.emit = emit; this.ports = ports; }
  private update(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    this.emit(this.state);
  }
  private release() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
  }
  cancel(notify = true) {
    this.epoch++;
    const recorder = this.recorder;
    this.recorder = undefined;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    this.release();
    if (this.state.url) URL.revokeObjectURL(this.state.url);
    this.state = empty();
    if (notify) this.emit(this.state);
  }
  stop() {
    if (this.state.phase !== 'recording') return;
    this.update({ phase: 'stopping' });
    clearInterval(this.timer);
    this.recorder?.stop();
    this.release();
  }
  async start() {
    this.cancel();
    const epoch = this.epoch;
    const mime = VOICE_MIMES.find((type) => this.ports.supports(type));
    if (!mime) { this.update({ error: 'unsupported' }); return; }
    this.update({ phase: 'requesting' });
    try {
      const stream = await this.ports.getStream();
      if (epoch !== this.epoch) { stream.getTracks().forEach((track) => track.stop()); return; }
      this.stream = stream;
      const recorder = this.ports.create(stream, mime);
      this.recorder = recorder;
      const chunks: Blob[] = [];
      let bytes = 0;
      recorder.ondataavailable = (event) => {
        if (epoch !== this.epoch || !event.data.size) return;
        bytes += event.data.size;
        if (bytes > MAX_VOICE_BYTES) { this.cancel(); this.update({ error: 'size' }); return; }
        chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (epoch === this.epoch) { this.cancel(); this.update({ error: 'recording' }); }
      };
      recorder.onstop = () => {
        if (epoch !== this.epoch) return;
        this.release();
        const actualMime = recorder.mimeType || mime;
        const blob = new Blob(chunks, { type: actualMime });
        if (!blob.size) { this.cancel(); this.update({ error: 'recording' }); return; }
        const extension = actualMime.startsWith('audio/webm') ? 'weba' : 'm4a';
        const file = new File([blob], `voice-${crypto.randomUUID()}.${extension}`, { type: actualMime });
        this.update({ phase: 'preview', file, url: URL.createObjectURL(blob) });
      };
      const started = this.ports.now();
      recorder.start(1000);
      this.update({ phase: 'recording', elapsed: 0 });
      this.timer = setInterval(() => {
        if (epoch !== this.epoch) return;
        const elapsed = Math.min(MAX_VOICE_MS, this.ports.now() - started);
        this.update({ elapsed });
        if (elapsed >= MAX_VOICE_MS) this.stop();
      }, 100);
    } catch {
      if (epoch === this.epoch) { this.cancel(); this.update({ error: 'microphone' }); }
    }
  }
}
