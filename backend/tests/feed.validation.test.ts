import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PublicHttpError } from '../src/shared/public-http-error';
import { feedCursor, feedPage, feedWindowStart } from '../src/modules/posts/feed.validation';

const now = new Date('2026-12-24T12:00:00.000Z');
const cursor = (changes: Record<string, unknown> = {}) =>
  Buffer.from(JSON.stringify({
    version: 1,
    tab: 'popular',
    tag: null,
    asOf: '2026-12-24T12:00:00.000Z',
    before: { id: 21, createdAt: '2026-12-23T12:00:00.123456Z', likesCount: 8 },
    ...changes,
  })).toString('base64url');

function hasCode(code: string) {
  return (error: unknown) => error instanceof PublicHttpError && error.getStatus() === 400 &&
    (error.getResponse() as { error: { code: string } }).error.code === code;
}

test('a first feed page defaults to for-you and anchors the time window', () => {
  assert.deepEqual(feedPage({}, now), {
    tab: 'for-you', tag: null, pageSize: 12, asOf: '2026-12-24T12:00:00.000Z',
  });
  assert.equal(feedPage({ tab: 'following', limit: '50' }, now).pageSize, 50);
});

test('tag scope accepts Russian, Hebrew and NFC without treating punctuation as a tag', () => {
  assert.equal(feedPage({ tag: '#МИНСК_2026' }, now).tag, 'минск_2026');
  assert.equal(feedPage({ tag: 'שלום' }, now).tag, 'שלום');
  assert.equal(feedPage({ tag: 'Cafe\u0301' }, now).tag, 'café');
  for (const tag of ['', '#', 'a b', 'a-b', 'x%_', '🙂', '\0', 'x'.repeat(501)])
    assert.throws(() => feedPage({ tag }, now), hasCode('VALIDATION_ERROR'), tag);
});

test('unknown, repeated and out-of-range query values are rejected before database access', () => {
  for (const query of [
    { tab: 'unknown' }, { tab: ['popular', 'following'] }, { limit: '0' }, { limit: '51' },
    { limit: '1.5' }, { limit: '01' }, { limit: 12 }, { tag: ['one', 'two'] },
    { cursor: ['one', 'two'] }, { tab: null }, { limit: null }, { cursor: null },
    { sort: 'asc' }, { viewerId: 'another-account' },
  ]) assert.throws(() => feedPage(query, now), hasCode('VALIDATION_ERROR'));
});

test('next-page cursor preserves asOf, score and PostgreSQL microseconds', () => {
  const page = feedPage({ tab: 'popular', cursor: cursor(), limit: '5' }, new Date('2026-12-25T10:00:00Z'));
  assert.deepEqual(page, {
    tab: 'popular', tag: null, pageSize: 5, asOf: '2026-12-24T12:00:00.000Z',
    before: { id: 21, createdAt: '2026-12-23T12:00:00.123456Z', likesCount: 8 },
  });
  const encoded = feedCursor(page, { id: 3, createdAt: '2026-12-22T11:00:00.654321Z', likesCount: 4 });
  assert.deepEqual(feedPage({ tab: 'popular', cursor: encoded }, now).before,
    { id: 3, createdAt: '2026-12-22T11:00:00.654321Z', likesCount: 4 });
});

test('cursor from another tab or tag cannot silently mix page chains', () => {
  assert.throws(() => feedPage({ tab: 'following', cursor: cursor() }, now), hasCode('INVALID_CURSOR'));
  assert.throws(() => feedPage({ tab: 'popular', tag: 'минск', cursor: cursor() }, now), hasCode('INVALID_CURSOR'));
  assert.throws(() => feedPage({ tab: 'popular', cursor: cursor({ tag: 'минск' }) }, now), hasCode('INVALID_CURSOR'));
  assert.equal(feedPage({ tab: 'popular', tag: 'МИНСК', cursor: cursor({ tag: 'минск' }) }, now).tag, 'минск');
});

test('malformed, future and impossible cursor positions fail with a public cursor error', () => {
  const invalid = [
    '', 'not-json', ' '.repeat(2), cursor() + '=', 'x'.repeat(4097),
    Buffer.from('null').toString('base64url'), cursor({ version: 2 }), cursor({ extra: true }),
    cursor({ asOf: '2026-12-25T12:00:00.000Z' }), cursor({ asOf: '2026-02-30T12:00:00.000Z' }),
    cursor({ asOf: '0001-01-03T00:00:00.000Z', before: { id: 1, createdAt: '0001-01-02T00:00:00.000Z', likesCount: 0 } }),
    cursor({ before: { id: 0, createdAt: '2026-12-23T12:00:00.000Z', likesCount: 1 } }),
    cursor({ before: { id: 1, createdAt: '2026-12-24T12:00:00.000001Z', likesCount: 1 } }),
    cursor({ before: { id: 1, createdAt: '2026-12-17T11:59:59.999999Z', likesCount: 1 } }),
    cursor({ before: { id: 1, createdAt: '2026-02-30T12:00:00.000Z', likesCount: 1 } }),
    cursor({ before: { id: 1, createdAt: '2026-12-23T12:00:00.000Z', likesCount: -1 } }),
    cursor({ before: { id: 1, createdAt: '2026-12-23T12:00:00.000Z', likesCount: 1.5 } }),
    cursor({ before: { id: 2147483648, createdAt: '2026-12-23T12:00:00.000Z', likesCount: 1 } }),
  ];
  for (const value of invalid)
    assert.throws(() => feedPage({ tab: 'popular', cursor: value }, now), hasCode('INVALID_CURSOR'));
});

test('seven-day boundary is inclusive and based on elapsed time across month and year changes', () => {
  assert.equal(feedWindowStart('2026-12-24T12:00:00.000Z'), '2026-12-17T12:00:00.000Z');
  assert.equal(feedWindowStart('2026-01-03T00:00:00.000Z'), '2025-12-27T00:00:00.000Z');
  assert.doesNotThrow(() => feedPage({ tab: 'popular', cursor: cursor({
    before: { id: 1, createdAt: '2026-12-17T12:00:00.000000Z', likesCount: 0 },
  }) }, now));
  assert.doesNotThrow(() => feedPage({ tab: 'for-you', cursor: cursor({
    tab: 'for-you', before: { id: 1, createdAt: '2020-01-01T00:00:00.000000Z', likesCount: 0 },
  }) }, now));
});
