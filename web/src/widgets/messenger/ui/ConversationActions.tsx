'use client';
import { useDictionary } from 'next-intlayer';
import { messagingContent, type Conversation } from '@/entities/message';
import { useConversationPreferences } from '@/features/messaging';
import { showAlert } from '@/shared/ui/Alert';
import { MessageMenu } from './MessageMenu';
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
  return (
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
    </MessageMenu>
  );
}
