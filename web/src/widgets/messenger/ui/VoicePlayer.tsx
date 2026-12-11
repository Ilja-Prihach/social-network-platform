'use client';
import { useEffect, useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { voiceContent } from '@/entities/message';
import styles from './Messenger.module.scss';

const clock = (seconds: number) => {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};
export function VoicePlayer({ src, durationMs, download }: {
  src: string; durationMs: number | null; download: string;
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
    const anotherStarted = (event: Event) => {
      if (event.target instanceof HTMLMediaElement && event.target !== node) node?.pause();
    };
    document.addEventListener('play', anotherStarted, true);
    return () => { document.removeEventListener('play', anotherStarted, true); node?.pause(); };
  }, [src]);
  return <div className={styles.voice_player}>
    <audio ref={audio} src={src} preload="none" aria-label={text.message.value}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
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
      <strong>{text.message.value}</strong>
      <input type="range" min={0} max={duration || 1} step={0.1}
        value={Math.min(position, duration)} disabled={failed || !duration}
        aria-label={text.seek.value} aria-valuetext={`${clock(position)} / ${clock(duration)}`}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (audio.current) audio.current.currentTime = value;
          setPosition(value);
        }} />
      <span className={styles.voice_player_meta}>
        <span dir="ltr">{clock(position)} / {clock(duration)}</span>
        <button type="button" className={styles.message_action} aria-label={`${text.speed.value}: ${speed}×`}
          onClick={() => { const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
            setSpeed(next); if (audio.current) audio.current.playbackRate = next;
          }}>{speed}×</button>
        <a href={download} download aria-label={text.download.value}>↓</a>
      </span>
    </div>
    {failed && <p className={styles.voice_player_error} role="alert">{text.unavailable.value} <a href={download} download>{text.download.value}</a></p>}
  </div>;
}
