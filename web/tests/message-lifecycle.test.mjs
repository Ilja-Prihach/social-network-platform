import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import {
  applyMessageChange,
  applyMessageReaction,
} from '../src/features/messaging/model/applyMessageChange.ts';
const key = ['messaging', 'actor', 'history', 'dialog'];
const message = {
  id: 'one',
  text: 'current',
  deletedAt: null,
  version: 2,
  readAt: '2026-01-01T10:00:02Z',
  deliveredAt: '2026-01-01T10:00:01Z',
};
function fixture() {
  const client = new QueryClient();
  client.setQueryData(key, {
    pages: [
      { token: 'mount', items: [message] },
      { token: 'older', items: [{ ...message, id: 'two' }] },
    ],
    pageParams: [null, 'cursor'],
  });
  return client;
}
test('older mutation snapshots do not overwrite newer lifecycle or receipt state', async () => {
  const client = fixture();
  try {
    await applyMessageChange(
      client,
      key,
      'one',
      { ...message, text: 'stale', version: 1 },
      () => true,
    );
    assert.equal(client.getQueryData(key).pages[0].items[0].text, 'current');
    await applyMessageChange(
      client,
      key,
      'one',
      { ...message, text: 'new', version: 3, readAt: null, deliveredAt: null },
      () => true,
    );
    assert.deepEqual(client.getQueryData(key).pages[0].items[0], {
      ...message,
      text: 'new',
      version: 3,
    });
  } finally {
    client.clear();
  }
});
test('personal hiding removes loaded rows and preserves pagination metadata', async () => {
  const client = fixture();
  try {
    await applyMessageChange(client, key, 'one', null, () => true);
    const cache = client.getQueryData(key);
    assert.deepEqual(cache.pages[0], { token: 'mount', items: [] });
    assert.equal(cache.pages[1].items[0].id, 'two');
    assert.deepEqual(cache.pageParams, [null, 'cursor']);
  } finally {
    client.clear();
  }
});
test('late results from a different account never patch caches', async () => {
  const client = fixture();
  try {
    await applyMessageChange(client, key, 'one', null, () => false);
    assert.equal(client.getQueryData(key).pages[0].items.length, 1);
  } finally {
    client.clear();
  }
});
test('an edited snapshot does not insert a message absent from current pages', async () => {
  const client = fixture();
  try {
    await applyMessageChange(client, key, 'absent', { ...message, id: 'absent' }, () => true);
    assert.equal(client.getQueryData(key).pages.flatMap((p) => p.items).length, 2);
  } finally {
    client.clear();
  }
});

test('confirmed deletion clears history and previews even if the following GET fails', async () => {
  const client = fixture();
  const preview = { id: 'dialog', lastMessage: { id: 'one', text: 'current', deletedAt: null } };
  client.setQueryData(['messaging', 'actor', 'list'], {
    pages: [{ items: [preview] }],
    pageParams: [null],
  });
  client.setQueryData(['messaging', 'actor', 'detail', 'dialog'], {
    value: preview,
    token: 'mount',
  });
  try {
    const tombstone = { ...message, text: null, deletedAt: '2026-01-01T11:00:00Z', version: 3 };
    await applyMessageChange(client, key, 'one', tombstone, () => true);
    await assert.rejects(
      client.fetchQuery({
        queryKey: key,
        queryFn: async () => {
          throw Error('offline');
        },
        retry: false,
      }),
    );
    assert.equal(client.getQueryData(key).pages[0].items[0].text, null);
    assert.equal(
      client.getQueryData(['messaging', 'actor', 'list']).pages[0].items[0].lastMessage.text,
      null,
    );
    assert.equal(
      client.getQueryData(['messaging', 'actor', 'detail', 'dialog']).value.lastMessage.text,
      null,
    );
  } finally {
    client.clear();
  }
});

test('hide and delete clear quotes in history context and selected reply preview', async () => {
  const client = fixture();
  const quoted = {
    ...message,
    id: 'reply',
    replyTo: {
      id: 'one',
      author: { profileId: 1, userName: 'Author' },
      text: 'current',
      state: 'available',
    },
  };
  client.setQueryData(['messaging', 'actor', 'context', 'dialog', 'one'], {
    pages: [{ items: [message, quoted] }],
    pageParams: [null],
  });
  client.setQueryData(['messaging', 'actor', 'reply-preview', 'dialog', 'one'], {
    items: [message],
  });
  try {
    await applyMessageChange(client, key, 'one', null, () => true);
    const context = client.getQueryData(['messaging', 'actor', 'context', 'dialog', 'one']);
    assert.equal(context.pages[0].items.length, 1);
    assert.equal(context.pages[0].items[0].replyTo.text, null);
    assert.equal(context.pages[0].items[0].replyTo.state, 'unavailable');
    assert.deepEqual(
      client.getQueryData(['messaging', 'actor', 'reply-preview', 'dialog', 'one']).items,
      [],
    );
  } finally {
    client.clear();
  }
});

test('reaction responses preserve edited text and never revive deleted messages', async () => {
  const client = fixture();
  try {
    const edited = { ...message, text: 'latest edit', version: 4, reactions: [], myReaction: null };
    client.setQueryData(key, { pages: [{ items: [edited] }], pageParams: [null] });
    await applyMessageReaction(
      client,
      key,
      { messageId: 'one', reactions: [{ emoji: '🦊', count: 1 }], myReaction: '🦊' },
      () => true,
    );
    const current = client.getQueryData(key).pages[0].items[0];
    assert.equal(current.text, 'latest edit');
    assert.equal(current.version, 4);
    assert.equal(current.myReaction, '🦊');
    client.setQueryData(key, {
      pages: [{ items: [{ ...edited, text: null, deletedAt: '2026-01-02T00:00:00Z' }] }],
      pageParams: [null],
    });
    await applyMessageReaction(
      client,
      key,
      { messageId: 'one', reactions: [{ emoji: '🦊', count: 1 }], myReaction: '🦊' },
      () => true,
    );
    assert.deepEqual(client.getQueryData(key).pages[0].items[0].reactions, []);
  } finally {
    client.clear();
  }
});
test('late reaction response from a different actor leaves caches untouched', async () => {
  const client = fixture();
  try {
    await applyMessageReaction(
      client,
      key,
      { messageId: 'one', reactions: [{ emoji: '🦊', count: 1 }], myReaction: '🦊' },
      () => false,
    );
    assert.equal(client.getQueryData(key).pages[0].items[0].myReaction, undefined);
  } finally {
    client.clear();
  }
});
