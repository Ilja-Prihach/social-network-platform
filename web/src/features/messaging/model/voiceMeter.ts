import type { VoiceMeter } from './voiceRecording';
export function createVoiceMeter(stream: MediaStream): VoiceMeter | undefined {
  if (typeof AudioContext === 'undefined') return;
  let context: AudioContext | undefined;
  try {
    context = new AudioContext();
    const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
    analyser.fftSize = 256; source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    void context.resume().catch(() => {});
    return {
      sample: () => {
        analyser.getFloatTimeDomainData(samples);
        return Math.sqrt(samples.reduce((sum,value) => sum + value * value,0) / samples.length);
      },
      close: () => { source.disconnect(); analyser.disconnect(); void context!.close().catch(() => {}); },
    };
  } catch { if (context) void context.close().catch(() => {}); }
}
