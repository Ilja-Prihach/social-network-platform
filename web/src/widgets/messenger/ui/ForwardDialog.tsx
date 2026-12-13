'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import {
  messagingContent, voiceContent,conversationName,
  messagePreviewText,
  type Conversation,
  type Message,
} from '@/entities/message';
import { availableForwardTarget } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import { ConversationAvatar } from './ConversationAvatar';
import styles from './Messenger.module.scss';
export type ConversationChoices = {
  items: Conversation[];
  hasNextPage: boolean;
  loading: boolean;
  error: boolean;
  more: () => void;
  retry: () => void;
  folder?: 'main' | 'hidden';
  switchFolder?: () => void;
};
export function ForwardDialog({
  actor,
  source,
  choices,
  pending,
  error,
  attemptTarget,
  onChoose,
  onClose,
}: {
  actor:string;
  source: Message | null;
  choices: ConversationChoices;
  pending: boolean;
  error: unknown;
  attemptTarget?: string;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const voiceText = useDictionary(voiceContent);
  const text = useDictionary(messagingContent),
    [filter, setFilter] = useState(''),
    [selected, setSelected] = useState<string | null>(null);
  const targets = choices.items.filter((item) =>
    conversationName(item).toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
  );
  const selectedTarget = availableForwardTarget(selected, targets);
  return (
    <MessageDialog
      title={text.forwardMessage.value}
      closeLabel={text.cancelAction.value}
      busy={pending}
      onClose={onClose}
    >
      <blockquote className={styles.forward_preview} dir="auto">
        {source && !source.deletedAt ? messagePreviewText(source, voiceText.message.value) : text.originalUnavailable.value}
      </blockquote>
      {!!error && <p role="alert">{text.forwardFailed.value}</p>}
      {attemptTarget ? (
        <div className={styles.forward_retry}>
          <p>{text.forwardRetry.value}</p>
          <button
            className={styles.message_action}
            type="button"
            disabled={pending}
            onClick={() => onChoose(attemptTarget)}
          >
            {text.retry.value}
          </button>
        </div>
      ) : (
        <>
          {choices.switchFolder && (
            <button
              className={styles.message_action}
              type="button"
              disabled={pending}
              onClick={() => {
                setSelected(null);
                choices.switchFolder?.();
              }}
            >
              {choices.folder === 'hidden' ? text.mainChats.value : text.hiddenChats.value}
            </button>
          )}
          <label className={styles.dialog_search}>
            {text.chooseConversation.value}
            <input
              type="search"
              value={filter}
              disabled={pending}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          <div
            className={styles.dialog_list}
            role="group"
            aria-label={text.chooseConversation.value}
          >
            {targets.map((item) => (
              <button
                key={item.id}
                className={styles.dialog_choice}
                type="button"
                aria-pressed={selectedTarget === item.id}
                disabled={pending || !source || !!source.deletedAt}
                onClick={() => setSelected(item.id)}
              >
                <ConversationAvatar actor={actor} conversation={item} />
                <span>{conversationName(item)}</span>
              </button>
            ))}
            {!targets.length && !choices.loading && <p>{text.noMatchingConversations.value}</p>}
            {choices.error && (
              <button className={styles.message_action} type="button" onClick={choices.retry}>
                {text.retry.value}
              </button>
            )}
            {choices.hasNextPage && (
              <button
                className={styles.message_action}
                type="button"
                disabled={choices.loading}
                onClick={choices.more}
              >
                {text.moreConversations.value}
              </button>
            )}
          </div>
          <div className={styles.action_buttons}>
            <button
              className={styles.message_action}
              type="button"
              disabled={pending || !selectedTarget || !source || !!source.deletedAt}
              onClick={() => selectedTarget && onChoose(selectedTarget)}
            >
              {text.confirmForward.value}
            </button>
            <button
              className={styles.message_action}
              type="button"
              disabled={pending}
              onClick={onClose}
            >
              {text.cancelAction.value}
            </button>
          </div>
        </>
      )}
    </MessageDialog>
  );
}
