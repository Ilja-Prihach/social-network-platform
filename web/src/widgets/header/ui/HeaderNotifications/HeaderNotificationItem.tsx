'use client';

import Link from 'next/link';
import type { NotificationItem } from '@/entities/notification';
import { formatNotificationRelativeTime, formatNotificationMessage } from '@/entities/notification';

import styles from './HeaderNotifications.module.scss';

type HeaderNotificationItemProps = {
  item: NotificationItem;
  itemTitle: string;
  newLabel: string;
  justNow: string;
  locale: string;
  postLikeText: string;
  followText: string;
  commentText: string;
  replyText: string;
  reactionText: string;
  messageText: string;
  href: string | null;
  onNavigate: () => void;
  onActivate: () => void;
  unavailableText: string;
};

export const HeaderNotificationItem = ({
  item,
  itemTitle,
  newLabel,
  justNow,
  locale,
  postLikeText,
  followText,
  commentText,
  replyText,
  reactionText,
  messageText,
  href,
  onNavigate,
  onActivate,
  unavailableText,
}: HeaderNotificationItemProps) => {
  const body = (
    <>
      <div className={styles.notification_item_header}>
        <span className={styles.notification_item_title}>{itemTitle}</span>
        {!item.isRead && <span className={styles.notification_item_new}>{newLabel}</span>}
      </div>
      <p className={styles.notification_message}>
        {formatNotificationMessage(item, {
          'post-like': postLikeText,
          follow: followText,
          'post-comment': commentText,
          'comment-reply': replyText,
          'comment-reaction': reactionText,
          message: messageText,
        })}
      </p>
      {item.target&&'conversationId' in item.target&&item.target.group&&<span className={styles.notification_time}>{item.target.group.title}</span>}
      <time className={styles.notification_time} dateTime={item.notifyAt}>
        {formatNotificationRelativeTime(item.notifyAt, locale, justNow)}
      </time>
      {item.kind && item.kind !== 'follow' && item.target === null && (
        <span className={styles.notification_time}>{unavailableText}</span>
      )}
    </>
  );
  return (
    <article
      className={styles.notification_item}
      data-notification-id={item.id}
      role={href ? undefined : 'button'}
      tabIndex={href ? undefined : 0}
      onClick={href ? undefined : onActivate}
      onKeyDown={(event) => {
        if (!href && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onActivate();
        }
      }}
    >
      {href ? (
        <Link
          href={href}
          scroll={false}
          onClick={() => {
            onActivate();
            onNavigate();
            // Repeated clicks may keep the same URL while the target is already mounted.
            if (item.target && 'postId' in item.target && item.target.commentId)
              document
                .getElementById(`post-comment-${item.target.commentId}`)
                ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }}
          className={styles.notification_link}
        >
          {body}
        </Link>
      ) : (
        body
      )}
    </article>
  );
};
