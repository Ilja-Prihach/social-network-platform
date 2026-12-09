'use client';
import { useDictionary, useLocale } from 'next-intlayer';
import { messagingContent, type ConversationSettings } from '@/entities/message';
import { useConversationMute } from '@/features/messaging';
import styles from './Messenger.module.scss';
export function ConversationIndicators({ settings }: { settings: ConversationSettings }) {
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const muted = useConversationMute(settings);
  const label = settings.mutedForever
    ? text.muted.value
    : settings.muteUntil
      ? `${text.muteUntil.value} ${new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(settings.muteUntil))}`
      : text.muted.value;
  return (
    <span className={styles.chat_indicators}>
      {settings.pinnedAt && (
        <span role="img" title={text.chatPinned.value} aria-label={text.chatPinned.value}>
          📌
        </span>
      )}
      {muted && (
        <span role="img" title={label} aria-label={label}>
          🔕
        </span>
      )}
      {settings.hiddenAt && (
        <span role="img" title={text.hiddenChats.value} aria-label={text.hiddenChats.value}>
          ▣
        </span>
      )}
    </span>
  );
}
