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
