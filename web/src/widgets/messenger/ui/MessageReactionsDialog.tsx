'use client';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { messagingContent, type Message } from '@/entities/message';
import { useMessageReactors } from '@/features/messaging';
import { EmojiPicker } from '@/shared/ui/EmojiPicker';
import { isApiError } from '@/shared/api/types';
import { MessageDialog } from './MessageDialog';
import { PeerAvatar } from './PeerAvatar';
import styles from './Messenger.module.scss';
export function MessageReactionPicker({
  message,
  pending,
  error,
  onSelect,
  onClose,
}: {
  message: Message | null;
  pending: boolean;
  error: unknown;
  onSelect: (emoji?: string) => void;
  onClose: () => void;
}) {
  const text = useDictionary(messagingContent);
  const available = !!message && !message.deletedAt;
  return (
    <MessageDialog
      title={text.chooseReaction.value}
      closeLabel={text.cancelAction.value}
      busy={pending}
      onClose={onClose}
    >
      {!available && <p>{text.originalUnavailable.value}</p>}
      {!!error && (
        <p role="alert">
          {isApiError(error) && error.status === 400
            ? text.invalidEmoji.value
            : text.reactionFailed.value}
        </p>
      )}
      <EmojiPicker
        allowCustom
        selected={message?.myReaction}
        disabled={pending || !available}
        onSelect={onSelect}
        onClose={onClose}
      />
      <div className={styles.action_buttons}>
        <button
          className={styles.message_action}
          type="button"
          disabled={pending || !available || !message?.myReaction}
          onClick={() => onSelect()}
        >
          {text.removeReaction.value}
        </button>
      </div>
    </MessageDialog>
  );
}
export function MessageReactorsDialog({
  actor,
  conversation,
  messageId,
  emoji,
  onClose,
}: {
  actor: string;
  conversation: string;
  messageId: string;
  emoji?: string;
  onClose: () => void;
}) {
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const query = useMessageReactors(actor, conversation, messageId, emoji);
  return (
    <MessageDialog
      title={`${text.reactors.value}${emoji ? ' ' + emoji : ''}`}
      closeLabel={text.cancelAction.value}
      onClose={onClose}
    >
      {query.isLoading && <p role="status">{text.loading.value}</p>}
      {query.isError && (
        <div role="alert">
          <p>{text.originalUnavailable.value}</p>
          <button
            className={styles.message_action}
            type="button"
            onClick={() => void query.refetch()}
          >
            {text.retry.value}
          </button>
        </div>
      )}
      <div className={styles.dialog_list}>
        {query.items.map((item) => (
          <Link
            className={styles.reactor_person}
            key={item.profileId}
            href={getLocalizedUrl(`/profile/${item.profileId}`, locale)}
          >
            <PeerAvatar name={item.userName} src={item.avatarUrl} />
            <span>{item.userName}</span>
            <span>{item.emoji}</span>
          </Link>
        ))}
        {!query.isError && !query.isLoading && !query.items.length && (
          <p>{text.noReactions.value}</p>
        )}
        {query.hasNextPage && (
          <button
            className={styles.message_action}
            type="button"
            disabled={query.isFetching}
            onClick={() => void query.fetchNextPage()}
          >
            {text.moreReactors.value}
          </button>
        )}
      </div>
    </MessageDialog>
  );
}
