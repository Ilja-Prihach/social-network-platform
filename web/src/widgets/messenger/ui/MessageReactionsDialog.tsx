'use client';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { messagingContent } from '@/entities/message';
import { useMessageReactors } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import { PeerAvatar } from './PeerAvatar';
import styles from './Messenger.module.scss';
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
