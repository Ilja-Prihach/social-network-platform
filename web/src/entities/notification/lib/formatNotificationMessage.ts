import type { NotificationItem } from '../model/types';

export type NotificationMessages = Record<
  'post-like' | 'follow' | 'post-comment' | 'comment-reply' | 'comment-reaction',
  string
> & { message?: string };

export function formatNotificationMessage(
  item: NotificationItem,
  messages: NotificationMessages,
): string {
  const template = item.kind ? messages[item.kind] : undefined;
  const name = item.actorName;
  return template && name ? template.replace('{name}', () => name) : item.message;
}
