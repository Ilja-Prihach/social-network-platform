import { PublicHttpError } from '../../shared/public-http-error';

export interface NotificationPageInput {
  pageSize: number;
  cursor?: number;
  direction: 'asc' | 'desc';
  isRead?: boolean;
}

function invalid(): PublicHttpError {
  return new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the notification fields');
}

function integer(value: unknown): number {
  const number = typeof value === 'string' && /^[1-9][0-9]*$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(number) || number > 2147483647) throw invalid();
  return number;
}

export function notificationPage(
  query: Record<string, unknown>,
  pathCursor?: string,
): NotificationPageInput {
  if (
    Object.keys(query).some(
      (key) => !['pageSize', 'cursor', 'sortBy', 'sortDirection', 'isRead'].includes(key),
    )
  )
    throw invalid();
  const pageSize = query.pageSize === undefined ? 12 : integer(query.pageSize);
  const cursor =
    pathCursor === undefined
      ? query.cursor === undefined
        ? undefined
        : integer(query.cursor)
      : integer(pathCursor);
  if (
    pageSize > 50 ||
    (query.sortBy !== undefined && query.sortBy !== 'notifyAt') ||
    (query.sortDirection !== undefined &&
      query.sortDirection !== 'asc' &&
      query.sortDirection !== 'desc') ||
    (pathCursor !== undefined && query.cursor !== undefined && integer(query.cursor) !== cursor) ||
    (query.isRead !== undefined && query.isRead !== 'true' && query.isRead !== 'false')
  )
    throw invalid();
  return {
    pageSize,
    cursor,
    direction: query.sortDirection === 'asc' ? 'asc' : 'desc',
    isRead: query.isRead === undefined ? undefined : query.isRead === 'true',
  };
}

export function notificationReadIds(body: unknown): number[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => key !== 'ids') ||
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > 100 ||
    input.ids.some((id) => !Number.isInteger(id) || id <= 0 || id > 2147483647)
  )
    throw invalid();
  return [...new Set(input.ids as number[])];
}
