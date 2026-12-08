import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { reconcileHistory } from '../src/features/messaging/model/reconcileHistory.ts';
import {
  selectReply,
  beginSend,
  editDraft,
  emptyDraft,
  finishSend,
  failSend,
  forActor,
  mergeMessages,
} from '../src/features/messaging/model/messageState.ts';

test('retry retains the original id and body after an unknown result and editing', () => {
  let state = beginSend(editDraft(emptyDraft(), 'Original'), 'attempt-1');
  state = failSend(state, 'attempt-1');
  state = editDraft(state, 'Next message');
  const retry = beginSend(state, 'must-not-use');
  assert.equal(retry.attempt.id, 'attempt-1');
  assert.equal(retry.attempt.text, 'Original');
  assert.equal(retry.text, 'Next message');
  assert.equal(retry.pending, true);
});

test('acknowledgement never clears text typed while sending or changes another attempt', () => {
  let state = beginSend(editDraft(emptyDraft(), 'Original'), 'attempt-1');
  assert.equal(beginSend(state, 'duplicate'), state);
  state = editDraft(state, 'Next message');
  assert.equal(finishSend(state, 'other-attempt'), state);
  const completed = finishSend(state, 'attempt-1');
  assert.equal(completed.text, 'Next message');
  assert.equal(completed.attempt, null);
  const untouched = beginSend(editDraft(emptyDraft(), 'Hello'), 'attempt-2');
  assert.equal(finishSend(untouched, 'attempt-2').text, '');
});

test('a rejected request can be corrected without losing the draft or retrying a bad attempt', () => {
  const sending = beginSend(editDraft(emptyDraft(), 'Invalid text'), 'rejected-attempt');
  const rejected = failSend(sending, 'rejected-attempt', true);
  assert.equal(rejected.text, 'Invalid text');
  assert.equal(rejected.attempt, null);
  const corrected = beginSend(editDraft(rejected, 'Corrected text'), 'new-attempt');
  assert.equal(corrected.attempt.id, 'new-attempt');
  assert.equal(corrected.attempt.text, 'Corrected text');
});

test('late responses from another account are rejected before reaching the cache', async () => {
  let actor = 'A';
  let resolve;
  const response = new Promise((done) => {
    resolve = done;
  });
  const pending = forActor(
    'A',
    () => actor,
    () => response,
    () => assert.fail('not a session error'),
  );
  actor = 'B';
  resolve({ text: 'Private A' });
  await assert.rejects(pending, /Account changed/);
});

test('only session expiry and viewer mismatch reset identity, not message conflicts', async () => {
  let resets = 0;
  for (const [error, expected] of [
    [{ status: 409, data: { error: { code: 'MESSAGE_ATTEMPT_CONFLICT' } } }, 0],
    [{ status: 409, data: { error: { code: 'VIEWER_MISMATCH' } } }, 1],
    [{ status: 401, data: null }, 2],
  ]) {
    await assert.rejects(
      forActor(
        'A',
        () => 'A',
        async () => {
          throw error;
        },
        () => {
          resets++;
        },
      ),
    );
    assert.equal(resets, expected);
  }
});

test('overlapping pages and confirmed sends yield a stable chronological history', () => {
  const first = { id: 'b', createdAt: '2026-01-01T10:00:00.123456Z' };
  const older = { id: 'a', createdAt: first.createdAt };
  const newest = { id: 'c', createdAt: '2026-01-01T10:00:00.123457Z' };
  assert.deepEqual(
    mergeMessages([
      [newest, first],
      [first, older],
    ]).map((x) => x.id),
    ['a', 'b', 'c'],
  );
});

test('a late send from the previous screen preserves a new initial history request', async () => {
  const client = new QueryClient();
  const key = ['messaging', 'A', 'history', 'dialog'];
  client.setQueryData(key, { pages: [{ items: [], token: 'old-screen' }], pageParams: [null] });
  client.removeQueries({ queryKey: key });
  let resolvePage;
  let signal;
  let requests = 0;
  const page = new Promise((resolve) => {
    resolvePage = resolve;
  });
  const observer = new InfiniteQueryObserver(client, {
    queryKey: key,
    queryFn: (context) => {
      signal = context.signal;
      return ++requests === 1
        ? page
        : Promise.resolve({
            items: [{ id: 'confirmed' }, { id: 'older' }],
            token: 'new-screen',
            nextCursor: 'older-cursor',
          });
    },
    initialPageParam: null,
    getNextPageParam: () => undefined,
    retry: false,
    gcTime: 0,
  });
  const unsubscribe = observer.subscribe(() => {});
  const confirmation = reconcileHistory(client, key, () => true);
  try {
    await tick();
    assert.equal(signal.aborted, false, 'late send must not cancel the reopened screen request');
    resolvePage({ items: [{ id: 'older' }], token: 'new-screen', nextCursor: 'older-cursor' });
    await confirmation;
    const cached = client.getQueryData(key);
    assert.equal(cached.pages[0].token, 'new-screen');
    assert.equal(cached.pages[0].nextCursor, 'older-cursor');
    assert.deepEqual(
      cached.pages[0].items.map((item) => item.id),
      ['confirmed', 'older'],
    );
    assert.equal(observer.getCurrentResult().status, 'success');
  } finally {
    resolvePage({ items: [], token: 'new-screen', nextCursor: null });
    await confirmation;
    unsubscribe();
    client.clear();
  }
});

test('late send snapshot preserves newer receipts already loaded into history', async () => {
  const client = new QueryClient();
  const key = ['messaging', 'actor', 'history', 'dialog'];
  const fresh = {
    id: 'confirmed',
    deliveredAt: '2026-01-01T10:00:01Z',
    readAt: '2026-01-01T10:00:02Z',
  };
  client.setQueryData(key, { pages: [{ items: [fresh] }], pageParams: [null] });
  await reconcileHistory(client, key, () => true);
  assert.deepEqual(client.getQueryData(key).pages[0].items, [fresh]);
  client.clear();
});

test('late send reconciliation never resurrects a hidden message', async () => {
  const client = new QueryClient();
  const key = ['messaging', 'actor', 'history', 'dialog'];
  const observer = new InfiniteQueryObserver(client, {
    queryKey: key,
    queryFn: async () => ({ items: [], token: 'current' }),
    initialPageParam: null,
    getNextPageParam: () => undefined,
    retry: false,
    gcTime: 0,
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await reconcileHistory(client, key, () => true);
    assert.deepEqual(client.getQueryData(key).pages[0].items, []);
  } finally {
    unsubscribe();
    client.clear();
  }
});


test('reply retry retains original anchor while a later reply draft remains independent',()=>{
 let state=selectReply(editDraft(emptyDraft(),'First reply'),{id:'original',text:'Quote',authorProfileId:1});
 state=beginSend(state,'reply-attempt');assert.equal(state.attempt.replyToId,'original');
 state=failSend(state,'reply-attempt');state=selectReply(state,{id:'another',text:'Other quote',authorProfileId:2});
 const retry=beginSend(state,'not-used');assert.equal(retry.attempt.replyToId,'original');
 const finished=finishSend(retry,'reply-attempt');assert.equal(finished.replyTo.id,'another');assert.equal(finished.text,'First reply');
});
