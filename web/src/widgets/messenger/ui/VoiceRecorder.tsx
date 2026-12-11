'use client';
import { useDictionary } from 'next-intlayer';
import { voiceContent, pauseOtherVoice } from '@/entities/message';
import { useVoiceRecording } from '@/features/messaging';
import { Icon } from '@/shared/ui/Icon';
import styles from './Messenger.module.scss';

export function VoiceRecorder({ actor, conversation, disabled, onAdd }: {
  actor: string; conversation: string; disabled: boolean; onAdd: (file: File) => void;
}) {
  const voice = useVoiceRecording(actor, conversation);
  const text = useDictionary(voiceContent);
  const busy = voice.phase === 'recording' || voice.phase === 'requesting' || voice.phase === 'stopping';
  const seconds = Math.floor(voice.elapsed / 1000);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <section className={styles.voice_recorder} aria-label={text.record.value}>
    {voice.phase === 'idle' && <button type="button" className={styles.voice_record_button} disabled={disabled}
      aria-label={text.record.value} title={text.record.value} onClick={() => void voice.start()}>
      <span aria-hidden="true"><Icon iconId="mic-outline" /></span>
    </button>}
    {voice.phase === 'requesting' && <span role="status">{text.requesting.value}</span>}
    {(voice.phase === 'recording' || voice.phase === 'stopping') && <>
      <span className={styles.voice_timer}><span aria-hidden="true">●</span> {time} / 5:00</span>
      <button type="button" className={styles.message_action} disabled={voice.phase === 'stopping'} onClick={voice.stop}>{text.stop.value}</button>
    </>}
    {busy && <button type="button" className={styles.message_action} onClick={voice.cancel}>{text.cancel.value}</button>}
    {voice.phase === 'preview' && voice.url && <div className={styles.voice_preview}>
      <audio data-messaging-voice onPlay={(event) => pauseOtherVoice(event.currentTarget)} controls preload="metadata" src={voice.url} aria-label={text.preview.value} />
      <button type="button" className={styles.message_action} disabled={disabled || !voice.file} onClick={() => {
        if (!disabled && voice.file) { onAdd(voice.file); voice.cancel(); }
      }}>{text.add.value}</button>
      <button type="button" className={styles.message_action} onClick={voice.cancel}>{text.cancel.value}</button>
    </div>}
    <small>{text.limit.value}</small>
    {voice.error && <p role="alert">{voice.error === 'microphone' ? text.microphone.value : voice.error === 'unsupported' ? text.unsupported.value : voice.error === 'size' ? text.tooLarge.value : text.failed.value}</p>}
  </section>;
}
