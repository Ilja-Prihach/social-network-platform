'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { messagingContent, type Conversation } from '@/entities/message';
import { useConversationPreferences, useConversationMute } from '@/features/messaging';
import { showAlert } from '@/shared/ui/Alert';
import { isApiError } from '@/shared/api/types';
import { MessageMenu } from './MessageMenu';
import { MuteConversationDialog } from './MuteConversationDialog';
import styles from './Messenger.module.scss';
export function ConversationActions({
  actor,
  conversation,
}: {
  actor: string;
  conversation: Conversation;
}) {
  const text = useDictionary(messagingContent),
    preferences = useConversationPreferences(actor);
  const [muteOpen, setMuteOpen] = useState(false);
  const muted = useConversationMute(conversation.settings);
  return (
    <>
      <MessageMenu label={text.chatSettings.value}>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => {
            void preferences
              .update(conversation.id, { hidden: !conversation.settings.hiddenAt })
              .catch(() => showAlert(text.settingsFailed.value, 'error'));
          }}
        >
          {conversation.settings.hiddenAt ? text.restoreChat.value : text.hideChat.value}
        </button>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => {
            if (!muted) setMuteOpen(true);
            else
              void preferences
                .update(conversation.id, { mute: null })
                .catch(() => showAlert(text.settingsFailed.value, 'error'));
          }}
        >
          {muted ? text.unmuteChat.value : text.muteChat.value}
        </button>
        <button
          type="button"
          className={styles.message_action}
          disabled={preferences.pending}
          onClick={() => {
            void preferences
              .update(conversation.id, { pinned: !conversation.settings.pinnedAt })
              .catch((cause) => {
                showAlert(
                  isApiError<{ error?: { code?: string } }>(cause) &&
                    cause.data?.error?.code === 'CHAT_PIN_LIMIT'
                    ? text.pinLimit.value
                    : text.settingsFailed.value,
                  'error',
                );
              });
          }}
        >
          {conversation.settings.pinnedAt ? text.unpinChat.value : text.pinChat.value}
        </button>
      </MessageMenu>
      {muteOpen && (
        <MuteConversationDialog
          actor={actor}
          id={conversation.id}
          onClose={() => setMuteOpen(false)}
        />
      )}
    </>
  );
}
