'use client';
import { useEffect, useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { voiceContent, pauseOtherVoice } from '@/entities/message';
import { VoiceWaveform } from './VoiceWaveform';
import styles from './Messenger.module.scss';

const clock = (seconds: number) => {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};
export function VoicePlayer({ src, durationMs, download, waveform, preview = false }: {
  src: string; durationMs: number | null; download?: string; waveform?: number[] | null; preview?: boolean;
}) {
  const text = useDictionary(voiceContent);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  const duration = Math.max(0, (durationMs ?? 0) / 1000);
  useEffect(() => {
    const node = audio.current;
    return () => { node?.pause(); };
  }, [src]);
  return <div className={styles.voice_player}>
    <audio data-messaging-voice ref={audio} src={src} preload="none" aria-label={text.message.value}
      onPlay={(event) => { pauseOtherVoice(event.currentTarget); setPlaying(true); }} onPause={() => setPlaying(false)}
      onEnded={() => { setPlaying(false); setPosition(0); }}
      onTimeUpdate={() => setPosition(audio.current?.currentTime ?? 0)}
      onError={() => { setPlaying(false); setFailed(true); }} />
    <button type="button" className={styles.voice_play_button} aria-label={playing ? text.pause.value : text.play.value}
      disabled={failed} onClick={() => {
        const node = audio.current;
        if (!node) return;
        if (playing) node.pause();
        else { node.playbackRate = speed; void node.play().catch(() => setFailed(true)); }
      }}><span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span></button>
    <div className={styles.voice_player_body}>
      <span className={styles.sr_only}>{preview ? text.preview.value : text.message.value}</span>
      <div className={styles.voice_seek_track} dir="ltr">
      <VoiceWaveform values={waveform} progress={duration ? position/duration : 0} />
      <input type="range" min={0} max={duration || 1} step={0.1}
        value={Math.min(position, duration)} disabled={failed || !duration}
        aria-label={text.seek.value} aria-valuetext={`${clock(position)} / ${clock(duration)}`}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (audio.current) audio.current.currentTime = value;
          setPosition(value);
        }} />
      </div>
      <span className={styles.voice_player_meta}>
        <span dir="ltr">{clock(position)} / {clock(duration)}</span>
        <button type="button" className={styles.message_action} aria-label={`${text.speed.value}: ${speed}×`}
          onClick={() => { const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
            setSpeed(next); if (audio.current) audio.current.playbackRate = next;
          }}>{speed}×</button>
        {download && <a href={download} download aria-label={text.download.value}>↓</a>}
      </span>
    </div>
    {failed && <p className={styles.voice_player_error} role="alert">{preview?text.previewUnavailable.value:text.unavailable.value} {download && <a href={download} download>{text.download.value}</a>}</p>}
  </div>;
}
