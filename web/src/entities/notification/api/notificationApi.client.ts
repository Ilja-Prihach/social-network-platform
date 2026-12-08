import { baseApi } from '@/shared/api/baseApi';
import type { GetNotificationsParams, NotificationPage } from '../model/types';
import {
  buildNotificationsPath,
  mapNotificationsPage,
  NOTIFICATIONS_DEFAULT_PAGE_SIZE,
  type RawNotificationsResponse,
} from './notificationApi.shared';

export { NOTIFICATIONS_DEFAULT_PAGE_SIZE };

export async function getNotificationsPage(
  {
    cursor,
    pageSize = NOTIFICATIONS_DEFAULT_PAGE_SIZE,
    sortBy,
    sortDirection,
    isRead,
  }: GetNotificationsParams = {},
  signal?: AbortSignal,
  actor?: string,
): Promise<NotificationPage> {
  const data = await baseApi<RawNotificationsResponse>(
    buildNotificationsPath({ cursor, pageSize, sortBy, sortDirection, isRead }),
    { signal, headers: actor ? { 'X-Expected-Viewer': actor } : undefined },
  );

  const currentCursor =
    typeof cursor === 'number' ? cursor : typeof cursor === 'string' ? Number(cursor) : null;

  return mapNotificationsPage(data, {
    pageSize: typeof pageSize === 'number' ? pageSize : Number(pageSize),
    currentCursor: Number.isFinite(currentCursor) ? currentCursor : null,
  });
}

export function markNotificationsRead(ids: number[], actor?: string) {
  return baseApi<void>('/api/v1/notifications/mark-as-read', {
    method: 'PUT',
    headers: { 'X-CSRF-Protection': '1', ...(actor ? { 'X-Expected-Viewer': actor } : {}) },
    body: { ids },
  });
}
