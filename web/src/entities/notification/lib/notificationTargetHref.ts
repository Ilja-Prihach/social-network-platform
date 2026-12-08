import { getLocalizedUrl } from 'intlayer';
import type { NotificationItem } from '../model/types';

export function notificationTargetHref(
  item: NotificationItem,
  locale: string,
  pathname: string | null,
  search: string,
): string | null {
  const target = item.target;
  if (!target || item.kind === 'follow') return null;
  if (item.kind === 'message') {
    if (
      !('conversationId' in target) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        target.conversationId,
      )
    )
      return null;
    return `${getLocalizedUrl('/messenger', locale)}?conversationId=${encodeURIComponent(target.conversationId)}`;
  }
  if (!('postId' in target)) return null;
  const valid = (value: number) => Number.isInteger(value) && value > 0 && value <= 2147483647;
  if (!valid(target.postId) || (target.commentId !== null && !valid(target.commentId))) return null;
  const feed = getLocalizedUrl('/feed', locale);
  const sameFeed = pathname === feed || pathname === getLocalizedUrl('/', locale);
  const query = new URLSearchParams(sameFeed ? search : '');
  query.set('postId', String(target.postId));
  if (target.commentId !== null) query.set('commentId', String(target.commentId));
  else query.delete('commentId');
  return `${sameFeed ? pathname : feed}?${query}`;
}
