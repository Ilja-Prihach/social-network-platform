import { PublicHttpError } from '../../shared/public-http-error';

export interface FeedPageInput {
  tab: 'for-you' | 'following' | 'popular';
  tag: string | null;
  pageSize: number;
  asOf: string;
  before?: { id: number; createdAt: string; likesCount: number };
}

const invalidQuery = () =>
  new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the feed filters');
const invalidCursor = () =>
  new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the feed from the beginning');

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value >= minimum && value <= 2147483647;
}

// Keep PostgreSQL microseconds as text; Date is used only to validate the calendar date.
function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' ||
    !/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.(?:\d{3}|\d{6})Z$/.test(value))
    return false;
  const milliseconds = `${value.slice(0, 23)}Z`;
  const parsed = new Date(milliseconds);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === milliseconds;
}

function microseconds(value: string): string {
  return `${value.slice(0, 20)}${value.slice(20, -1).padEnd(6, '0')}Z`;
}

function tagFilter(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > 501) throw invalidQuery();
  const tag = value.replace(/^#/, '').normalize('NFC').toLowerCase();
  if (!tag || tag.length > 500 || !/^[\p{L}\p{N}_]+$/u.test(tag)) throw invalidQuery();
  return tag;
}

export function feedPage(query: Record<string, unknown>, now = new Date()): FeedPageInput {
  if (Object.keys(query).some((key) => !['tab', 'tag', 'limit', 'cursor'].includes(key)))
    throw invalidQuery();
  const tab = query.tab === undefined ? 'for-you' : query.tab;
  if (tab !== 'for-you' && tab !== 'following' && tab !== 'popular') throw invalidQuery();
  const tag = tagFilter(query.tag);
  const limit = query.limit === undefined ? '12' : query.limit;
  if (typeof limit !== 'string' || !/^[1-9]\d?$/.test(limit) || Number(limit) > 50)
    throw invalidQuery();
  const page: FeedPageInput = { tab, tag, pageSize: Number(limit), asOf: now.toISOString() };
  if (query.cursor === undefined) return page;
  if (typeof query.cursor !== 'string') throw invalidQuery();
  if (!query.cursor.length || query.cursor.length > 4096 ||
    !/^[A-Za-z0-9_-]+$/.test(query.cursor)) throw invalidCursor();
  let decoded: unknown;
  try {
    const bytes = Buffer.from(query.cursor, 'base64url');
    if (bytes.toString('base64url') !== query.cursor) throw invalidCursor();
    decoded = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (!record(decoded) || Object.keys(decoded).length !== 5 ||
    decoded.version !== 1 || decoded.tab !== tab || decoded.tag !== tag ||
    !timestamp(decoded.asOf) || decoded.asOf.length !== 24 ||
    decoded.asOf > now.toISOString() ||
    (tab === 'popular' && !timestamp(feedWindowStart(decoded.asOf))) || !record(decoded.before)) throw invalidCursor();
  const before = decoded.before;
  if (Object.keys(before).length !== 3 || !integer(before.id, 1) ||
    !integer(before.likesCount, 0) || !timestamp(before.createdAt) ||
    microseconds(before.createdAt) > microseconds(decoded.asOf) ||
    (tab === 'popular' &&
      microseconds(before.createdAt) < microseconds(feedWindowStart(decoded.asOf))))
    throw invalidCursor();
  return {
    ...page,
    asOf: decoded.asOf,
    before: { id: before.id, createdAt: before.createdAt, likesCount: before.likesCount },
  };
}

export function feedCursor(page: FeedPageInput, before: NonNullable<FeedPageInput['before']>): string {
  // Opaque pagination data, not a credential. Session and visibility are checked on every read.
  return Buffer.from(JSON.stringify({
    version: 1, tab: page.tab, tag: page.tag, asOf: page.asOf,
    before: { id: before.id, createdAt: before.createdAt, likesCount: before.likesCount },
  })).toString('base64url');
}

export function feedWindowStart(asOf: string): string {
  return new Date(new Date(asOf).getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
}
