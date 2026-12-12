'use client';
import { useEffect, useRef, useState } from 'react';
import { createVoiceMeter } from './voiceMeter';
import { VoiceRecording, type VoiceState } from './voiceRecording';

export function useVoiceRecording(actor: string, conversation: string) {
  const [state, setState] = useState<VoiceState>({ phase: 'idle', elapsed: 0, file: null, url: null, waveform: [], error: null });
  const session = useRef<VoiceRecording | null>(null);
  useEffect(() => {
    const recording = new VoiceRecording(setState, {
      supports: (mime) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime),
      getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      create: (stream, mimeType) => new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 }),
      now: () => performance.now(),
      measure: createVoiceMeter,
    });
    session.current = recording;
    const hide = () => { if (document.visibilityState === 'hidden' && !['preview','paused'].includes(recording.state.phase)) recording.cancel(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      recording.cancel(false);
      if (session.current === recording) session.current = null;
      document.removeEventListener('visibilitychange', hide);
    };
  }, [actor, conversation]);
  return { ...state, start: () => session.current?.start(), stop: () => session.current?.stop() ?? Promise.resolve(null), pause: () => session.current?.pause(), resume: () => session.current?.resume(), cancel: () => session.current?.cancel() };
}
