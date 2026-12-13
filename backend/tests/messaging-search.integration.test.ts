import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { MessagingSearchService } from '../src/modules/messaging/messaging-search.service';
import { messagingFixture } from './messaging-context.fixture';

const status = (expected: number) => (error: unknown) =>
  typeof error === 'object' && error !== null && 'getStatus' in error &&
  typeof error.getStatus === 'function' && error.getStatus() === expected;

test('search HTTP authenticates, validates exact contracts and bounds per-actor work', async () =>
  messagingFixture(async ({ actors, messages, conversationId, request }) => {
    await messages.append(actors[0].id, conversationId, randomUUID(), 'HTTP needle');
    assert.equal((await request(0, 'GET', '/search?q=needle', undefined, { Cookie: '' })).status, 401);
    assert.equal((await request(0, 'GET', '/search?q=needle', undefined, { 'X-Expected-Viewer': actors[1].id })).status, 409);
    assert.equal((await request(0, 'GET', '/search?q=x')).status, 400);
    assert.equal((await request(2, 'GET', `/search?q=needle&conversationId=${conversationId}`)).status, 404);
    const response = await request(0, 'GET', '/search?q=needle');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const page = await response.json();
    assert.deepEqual(Object.keys(page).sort(), ['items', 'nextCursor']);
    assert.deepEqual(Object.keys(page.items[0]).sort(), ['author', 'authorProfileId', 'conversation', 'conversationId', 'createdAt', 'messageId', 'text']);
    assert.deepEqual(Object.keys(page.items[0].conversation.peer).sort(), ['avatarUrl', 'profileId', 'userName']);
    for (let i = 0; i < 28; i++) assert.equal((await request(0, 'GET', '/search?q=needle')).status, 200);
    assert.equal((await request(0, 'GET', '/search?q=needle')).status, 429);
    assert.equal((await request(1, 'GET', '/search?q=needle')).status, 200);
  }));

test('search filters membership and personal visibility before returning current text', async () =>
  messagingFixture(async ({ app, actors, messages, conversationId, pool }) => {
    const search = new MessagingSearchService(app.get(DatabaseService));
    const first = await messages.append(actors[0].id, conversationId, randomUUID(), 'Needle visible');
    const createdAt = new Date(Date.now() - 60_000).toISOString().slice(0, 19) + '.654321Z';
    await pool.query('UPDATE messages SET created_at=$2 WHERE id=$1', [first.id, createdAt]);
    const hidden = await messages.append(actors[0].id, conversationId, randomUUID(), 'Needle hidden');
    const deleted = await messages.append(actors[0].id, conversationId, randomUUID(), 'Needle deleted');
    await messages.remove(actors[0].id, conversationId, hidden.id, 'self');
    await messages.remove(actors[0].id, conversationId, deleted.id, 'everyone');
    const foreign = await messages.getOrCreate(actors[1].id, actors[2].id);
    await messages.append(actors[1].id, foreign.id, randomUUID(), 'Needle foreign');

    const page = await search.search(actors[0].id, { q: ' needle ' });
    assert.deepEqual(page.items, [{
      messageId: first.id, conversationId, authorProfileId: actors[0].profileId,author:{profileId:actors[0].profileId,userName:'Context0',avatarUrl:null},
      conversation: {kind:'direct',peer: { profileId: actors[1].profileId, userName: 'Context1', avatarUrl: null }},
      text: 'Needle visible', createdAt,
    }]);
    assert.equal(page.nextCursor, null);
    assert.equal((await search.search(actors[1].id, { q: 'needle', conversationId })).items.length, 2);
    await assert.rejects(search.search(actors[0].id, { q: 'needle', conversationId: foreign.id }), status(404));

    await pool.query('INSERT INTO conversation_preferences(account_id,conversation_id,hidden_at) VALUES($1,$2,now())', [actors[0].id, conversationId]);
    assert.equal((await search.search(actors[0].id, { q: 'needle' })).items.length, 0);
    assert.equal((await search.search(actors[0].id, { q: 'needle', conversationId })).items.length, 1);
    await messages.edit(actors[0].id, conversationId, first.id, 'Replacement text', 0);
    assert.equal((await search.search(actors[0].id, { q: 'needle', conversationId })).items.length, 0);
    assert.equal((await search.search(actors[0].id, { q: 'replacement', conversationId })).items[0].text, 'Replacement text');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_receipts WHERE read_at IS NOT NULL')).rows[0].n, 0);
  }));

test('search escapes patterns and paginates equal microsecond timestamps with scope-bound cursors', async () =>
  messagingFixture(async ({ app, actors, messages, conversationId, pool }) => {
    const search = new MessagingSearchService(app.get(DatabaseService));
    const literal = await messages.append(actors[0].id, conversationId, randomUUID(), '100%_\\literal');
    await messages.append(actors[0].id, conversationId, randomUUID(), '100XXliteral');
    assert.deepEqual((await search.search(actors[0].id, { q: '%_\\' })).items.map(item => item.messageId), [literal.id]);
    await messages.append(actors[0].id, conversationId, randomUUID(), "'; SELECT secret --");
    assert.equal((await search.search(actors[0].id, { q: "'; SELECT secret --" })).items.length, 1);
    await pool.query(`INSERT INTO messages(conversation_id,author_id,client_message_id,text,created_at)
      SELECT $1,$2,gen_random_uuid(),'Paged needle', '2026-01-01T10:00:00.123456Z'::timestamptz
      FROM generate_series(1,48)`, [conversationId, actors[0].id]);
    await pool.query(`INSERT INTO message_hides(message_id,account_id)
      SELECT id,$1 FROM messages WHERE text='Paged needle' ORDER BY id DESC LIMIT 25`, [actors[0].id]);
    const expected = (await pool.query(`SELECT id FROM messages m WHERE text='Paged needle'
      AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)
      ORDER BY created_at DESC,id DESC`, [actors[0].id])).rows.map(row => row.id);
    const first = await search.search(actors[0].id, { q: 'paged' });
    assert.equal(first.items.length, 20);
    assert.ok(first.nextCursor);
    assert.equal(first.items[0].createdAt, '2026-01-01T10:00:00.123456Z');
    const second = await search.search(actors[0].id, { q: 'paged', cursor: first.nextCursor });
    assert.equal(second.items.length, 3);
    assert.equal(second.nextCursor, null);
    assert.deepEqual([...first.items, ...second.items].map(item => item.messageId), expected);
    for (const query of [
      { q: 'needle', cursor: first.nextCursor },
      { q: 'paged', conversationId, cursor: first.nextCursor },
      { q: 'paged', cursor: 'invalid' }, { q: 'x' }, { q: '  ' }, { q: 'x'.repeat(201) },
      { q: ['paged'] }, { q: 'paged', extra: 'no' }, { q: 'xx\0' }, { q: 'xx\ud800' },
      { q: 'paged', conversationId: 'not-a-uuid' },
    ]) await assert.rejects(search.search(actors[0].id, query), status(400));
    await assert.rejects(search.search(actors[1].id, { q: 'paged', cursor: first.nextCursor }), status(400));
    assert.equal((await search.search(actors[0].id, { q: '😀'.repeat(200) })).items.length, 0);
  }));
