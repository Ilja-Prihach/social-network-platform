import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { isConversationMuted, updateConversationDetail } from '../src/features/messaging/model/conversationPreferencesState.ts';
import { applyMessageChange } from '../src/features/messaging/model/applyMessageChange.ts';

test('mute uses the exact deadline and clearing does not retain stale forever state', () => {
  const settings = {
    hiddenAt: null,
    pinnedAt: null,
    muteUntil: '2030-01-01T01:00:00Z',
    mutedForever: false,
  };
  const deadline = Date.parse(settings.muteUntil);
  assert.equal(isConversationMuted(settings, deadline - 1), true);
  assert.equal(isConversationMuted(settings, deadline), false);
  assert.equal(
    isConversationMuted({ ...settings, muteUntil: null, mutedForever: true }, deadline),
    true,
  );
  assert.equal(isConversationMuted({ ...settings, muteUntil: null }, deadline), false);
});

test('personal hiding clears pin text in actor caches without touching the other actor', async () => {
  const client = new QueryClient();
  const message = { id: 'one', text: 'private original', version: 0 };
  const key = ['messaging', 'actor', 'pins', 'conversation'];
  const peer = ['messaging', 'peer', 'pins', 'conversation'];
  const cached = { pages: [{ items: [message], nextCursor: null }], pageParams: [null] };
  client.setQueryData(key, cached);
  client.setQueryData(peer, cached);
  try {
    await applyMessageChange(
      client,
      ['messaging', 'actor', 'history', 'conversation'],
      'one',
      null,
      () => true,
    );
    assert.deepEqual(client.getQueryData(key).pages[0].items, []);
    assert.equal(client.getQueryData(peer).pages[0].items[0].text, 'private original');
  } finally {
    client.clear();
  }
});

test('preference changes preserve detail validation wrapper and do not invent unopened cache entries', () => {
  const old = { id: 'chat', settings: { hiddenAt: null } };
  const changed = { ...old, settings: { hiddenAt: '2030-01-01T00:00:00Z' } };
  const cached = { token: 'current-observer', value: old };
  const result = updateConversationDetail(cached, changed);
  assert.equal(result.token, cached.token);
  assert.equal(result.value, changed);
  assert.equal(cached.value, old);
  assert.equal(updateConversationDetail(undefined, changed), undefined);
});
