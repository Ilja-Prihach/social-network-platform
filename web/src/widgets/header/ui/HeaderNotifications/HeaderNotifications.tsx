'use client';

import { commentContextKey } from '@/features/post/post-comments';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDictionary, useLocale } from 'next-intlayer';
import { useQueryClient } from '@tanstack/react-query';

import {
  useMarkNotificationsReadMutation,
  useNotificationsInfiniteQuery,
  useNotificationRealtimeSync,
  type NotificationItem,
  formatNotificationMessage,
  notificationTargetHref,
} from '@/entities/notification';
import { showAlert } from '@/shared/ui/Alert';
import { Icon } from '@/shared/ui/Icon/Icon';
import { useMessagingRealtime } from '@/features/messaging';

import headerNotificationsContent from '../../header-notifications.content';
import { HeaderNotificationItem } from './HeaderNotificationItem';
import styles from './HeaderNotifications.module.scss';
import { useNotificationInfiniteScroll } from './useNotificationInfiniteScroll';
import { useNotificationPanelDismiss } from './useNotificationPanelDismiss';
import { useVisibleNotificationsRead } from './useVisibleNotificationsRead';

type HeaderNotificationsProps = {
  userId: string;
};

export const HeaderNotifications = ({ userId }: HeaderNotificationsProps) => {
  const queryClient = useQueryClient();
  const content = useDictionary(headerNotificationsContent);
  const { activeConversation } = useMessagingRealtime();
  const { locale } = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const search = useSearchParams();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelBodyRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const notificationsQuery = useNotificationsInfiniteQuery(userId, true);
  const { mutateAsync: markRead } = useMarkNotificationsReadMutation(userId);
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = notificationsQuery;

  const items = useMemo(
    () => notificationsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [notificationsQuery.data],
  );
  const unreadCount = notificationsQuery.data?.pages[0]?.notReadCount ?? 0;
  const labels = {
    title: toText(content.title),
    itemTitle: toText(content.itemTitle),
    newLabel: toText(content.newLabel),
    emptyState: toText(content.emptyState),
    loadError: toText(content.loadError),
    openAriaLabel: toText(content.openAriaLabel),
    justNow: toText(content.justNow),
    postLike: toText(content.postLike),
    follow: toText(content.profileFollow),
    comment: toText(content.postComment),
    reply: toText(content.commentReply),
    reaction: toText(content.commentReaction),
    message: toText(content.newMessage),
    targetUnavailable: toText(content.targetUnavailable),
    readError: toText(content.readError),
  };
  const postLike = labels.postLike;
  const follow = labels.follow;
  const comment = labels.comment;
  const reply = labels.reply;
  const reaction = labels.reaction;
  const message = labels.message;
  const onNewNotification = useCallback(
    (item: NotificationItem) => {
      if (
        item.kind === 'message' &&
        item.target &&
        'conversationId' in item.target &&
        item.target.conversationId === activeConversation &&
        document.visibilityState === 'visible' &&
        document.hasFocus()
      )
        return;
      if (
        item.kind === 'post-like' ||
        item.kind === 'follow' ||
        item.kind === 'post-comment' ||
        item.kind === 'comment-reply' ||
        item.kind === 'comment-reaction' ||
        item.kind === 'message'
      ) {
        showAlert(
          formatNotificationMessage(item, {
            'post-like': postLike,
            follow,
            'post-comment': comment,
            'comment-reply': reply,
            'comment-reaction': reaction,
            message,
          }),
          'notification',
          item.kind === 'follow'
            ? 'person-add-outline'
            : item.kind === 'post-comment' ||
                item.kind === 'comment-reply' ||
                item.kind === 'comment-reaction' ||
                item.kind === 'message'
              ? 'message-circle-outline'
              : 'heart-outline',
        );
      }
    },
    [postLike, follow, comment, reply, reaction, message, activeConversation],
  );
  useNotificationRealtimeSync({ enabled: true, userId, onNewNotification });
  const readError = labels.readError;
  const onRead = useCallback(
    (id: number, rollback: () => void) => {
      void markRead([id]).catch(() => {
        rollback();
        if (queryClient.getQueryData<{ userId: string } | null>(['me'])?.userId === userId)
          showAlert(readError, 'error');
      });
    },
    [markRead, readError, queryClient, userId],
  );

  const toggleOpen = () => {
    if (!isOpen) void notificationsQuery.refetch();
    setIsOpen((prev) => !prev);
  };

  const closePanel = useCallback(() => {
    setIsOpen(false);
  }, []);

  useNotificationPanelDismiss({
    isOpen,
    rootRef,
    onClose: closePanel,
  });

  useNotificationInfiniteScroll({
    enabled: isOpen,
    hasNextPage: Boolean(hasNextPage),
    isFetchingNextPage,
    loadMoreRef,
    rootRef: panelBodyRef,
    onLoadMore: () => {
      void fetchNextPage();
    },
  });

  useVisibleNotificationsRead({
    enabled: isOpen,
    items,
    rootRef: panelBodyRef,
    onRead,
  });

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={styles.trigger_button}
        aria-label={labels.openAriaLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={toggleOpen}
      >
        <Icon iconId="Outline bell" />
        {unreadCount > 0 && (
          <span className={styles.counter_badge}>{formatCount(unreadCount)}</span>
        )}
      </button>

      {isOpen && (
        <div className={styles.panel} role="dialog" aria-label={labels.title}>
          <div className={styles.panel_header}>
            <h2 className={styles.panel_title}>{labels.title}</h2>
          </div>

          <div className={styles.panel_body} ref={panelBodyRef}>
            {notificationsQuery.isLoading && (
              <div className={styles.loading_state}>{labels.title}...</div>
            )}

            {notificationsQuery.isError && (
              <div className={styles.error_state}>{labels.loadError}</div>
            )}

            {!notificationsQuery.isLoading && !notificationsQuery.isError && items.length === 0 && (
              <div className={styles.empty_state}>{labels.emptyState}</div>
            )}

            {!notificationsQuery.isLoading &&
              !notificationsQuery.isError &&
              items.map((item) => (
                <HeaderNotificationItem
                  key={item.id}
                  item={item}
                  itemTitle={labels.itemTitle}
                  newLabel={labels.newLabel}
                  justNow={labels.justNow}
                  locale={locale}
                  postLikeText={labels.postLike}
                  followText={labels.follow}
                  commentText={labels.comment}
                  replyText={labels.reply}
                  reactionText={labels.reaction}
                  messageText={labels.message}
                  href={notificationTargetHref(item, locale, pathname, search?.toString() ?? '')}
                  onNavigate={() => {
                    closePanel();
                    if (item.target && 'postId' in item.target && item.target.commentId)
                      void queryClient.invalidateQueries({
                        queryKey: commentContextKey(
                          String(item.target.postId),
                          userId,
                          item.target.commentId,
                        ),
                        exact: true,
                      });
                  }}
                  unavailableText={labels.targetUnavailable}
                  onActivate={() => {
                    if (!item.isRead) onRead(item.id, () => {});
                  }}
                />
              ))}

            {isFetchingNextPage && <div className={styles.loading_more}>{labels.title}...</div>}

            <div ref={loadMoreRef} className={styles.load_more_trigger} aria-hidden />
          </div>
        </div>
      )}
    </div>
  );
};

type DictionaryText = string | { value: string };
const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

const formatCount = (value: number) => {
  if (value > 99) {
    return '99+';
  }

  return String(value);
};
