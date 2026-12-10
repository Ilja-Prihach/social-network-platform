'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { messagingContent, type ConversationPreferenceUpdate } from '@/entities/message';
import { useConversationPreferences } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import styles from './Messenger.module.scss';
export function MuteConversationDialog({
  actor,
  id,
  onClose,
}: {
  actor: string;
  id: string;
  onClose: () => void;
}) {
  const text = useDictionary(messagingContent),
    preferences = useConversationPreferences(actor);
  const [date, setDate] = useState(''),
    [error, setError] = useState<string | null>(null);
  const apply = async (mute: ConversationPreferenceUpdate['mute']) => {
    setError(null);
    try {
      if (await preferences.update(id, { mute })) onClose();
    } catch {
      setError(text.settingsFailed.value);
    }
  };
  return (
    <MessageDialog
      title={text.muteChat.value}
      closeLabel={text.cancelAction.value}
      busy={preferences.pending}
      onClose={onClose}
    >
      <div className={styles.mute_options}>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => void apply({ seconds: 3600 })}
        >
          {text.muteHour.value}
        </button>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => void apply({ seconds: 86400 })}
        >
          {text.muteDay.value}
        </button>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => void apply('forever')}
        >
          {text.muteForever.value}
        </button>
      </div>
      <form
        className={styles.mute_custom}
        onSubmit={(event) => {
          event.preventDefault();
          const deadline = new Date(date);
          if (!Number.isFinite(deadline.getTime()) || deadline.getTime() <= Date.now()) {
            setError(text.muteInvalid.value);
            return;
          }
          void apply({ until: deadline.toISOString() });
        }}
      >
        <label>
          {text.muteCustom.value}
          <input
            type="datetime-local"
            value={date}
            required
            disabled={preferences.pending}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <button
          className={styles.message_action}
          type="submit"
          disabled={preferences.pending || !date}
        >
          {text.muteChat.value}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </MessageDialog>
  );
}
