'use client';
import { useEffect, useRef, useState } from 'react';
import { VoiceRecording, type VoiceState } from './voiceRecording';

export function useVoiceRecording(actor: string, conversation: string) {
  const [state, setState] = useState<VoiceState>({ phase: 'idle', elapsed: 0, file: null, url: null, error: null });
  const session = useRef<VoiceRecording | null>(null);
  useEffect(() => {
    const recording = new VoiceRecording(setState, {
      supports: (mime) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime),
      getStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      create: (stream, mimeType) => new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 }),
      now: () => performance.now(),
    });
    session.current = recording;
    const hide = () => { if (document.visibilityState === 'hidden' && recording.state.phase !== 'preview') recording.cancel(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      recording.cancel(false);
      if (session.current === recording) session.current = null;
      document.removeEventListener('visibilitychange', hide);
    };
  }, [actor, conversation]);
  return { ...state, start: () => session.current?.start(), stop: () => session.current?.stop(), cancel: () => session.current?.cancel() };
}
