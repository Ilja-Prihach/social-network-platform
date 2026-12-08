import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createMessagingConnection } from '../src/features/messaging/realtime/createMessagingConnection.ts';
import { createReadTracker } from '../src/features/messaging/realtime/readTracker.ts';

const id = '11111111-1111-4111-8111-111111111111';
class Socket {
  handlers = new Map();
  connected = true;
  calls = [];
  fail = false;
  connects = 0;
  on(name, fn) {
    this.handlers.set(name, fn);
    return this;
  }
  off(name) {
    this.handlers.delete(name);
    return this;
  }
  fire(name, value) {
    this.handlers.get(name)?.(value);
  }
  connect() {
    this.connects++;
    return this;
  }
  disconnect() {
    this.connected = false;
    return this;
  }
  timeout() {
    return this;
  }
  async emitWithAck(name, body) {
    this.calls.push([name, body]);
    if (this.fail) throw new Error('lost ack');
    return { ok: true, items: [] };
  }
}
function setup(overrides = {}) {
  const socket = new Socket();
  let actor = 'A',
    syncs = 0,
    invalid = 0;
  const connection = createMessagingConnection({
    socket,
    actor: 'A',
    profileId: 1,
    current: () => actor,
    loadPending: async () => [],
    refresh: async () => {
      syncs++;
    },
    onState: () => {},
    onPresence: () => {},
    onTyping: () => {},
    onSessionInvalid: () => {
      invalid++;
    },
    pause: async () => {},
    ...overrides,
  });
  return {
    socket,
    connection,
    setActor: (value) => {
      actor = value;
    },
    syncs: () => syncs,
    invalid: () => invalid,
  };
}
test('opening a socket never marks messages delivered before a protected fetch', async () => {
  const s = setup();
  s.socket.fire('messaging.ready', { profileId: 1 });
  await tick();
  assert.equal(
    s.socket.calls.some(([event]) => event === 'message.delivered'),
    false,
  );
  assert.equal(s.syncs(), 1);
  s.connection.stop();
});
test('pending messages are acknowledged only after fetching, and duplicate ids are bounded', async () => {
  let fetched = false,
    loads = 0;
  const s = setup({
    loadPending: async () => {
      fetched = true;
      loads++;
      return loads === 1 ? [{ id }, { id }] : [];
    },
  });
  s.socket.fire('messaging.ready', { profileId: 1 });
  await tick();
  assert.equal(fetched, true);
  assert.deepEqual(
    s.socket.calls.filter(([event]) => event === 'message.delivered'),
    [['message.delivered', { ids: [id] }]],
  );
  s.connection.stop();
});
test('a late fetch after actor change cannot ACK, refresh or display that actor data', async () => {
  let resolve;
  const pending = new Promise((done) => {
    resolve = done;
  });
  const s = setup({ loadPending: () => pending });
  s.socket.fire('messaging.ready', { profileId: 1 });
  s.setActor('B');
  resolve([{ id }]);
  await tick();
  assert.equal(s.socket.calls.length, 0);
  assert.equal(s.syncs(), 0);
  s.connection.stop();
});
test('wrong ready identity closes the channel without syncing private messages', async () => {
  const s = setup();
  s.socket.fire('messaging.ready', { profileId: 2 });
  await tick();
  assert.equal(s.invalid(), 1);
  assert.equal(s.syncs(), 0);
  assert.equal(s.socket.connected, false);
});
test('read IDs wait for ready, are sent idempotently and stay queued after lost ACK', async () => {
  const s = setup();
  s.connection.read([id, id]);
  assert.equal(s.socket.calls.length, 0);
  s.socket.fail = true;
  s.socket.fire('messaging.ready', { profileId: 1 });
  await tick();
  s.socket.fail = false;
  s.socket.fire('disconnect');
  s.socket.connected = true;
  s.socket.fire('messaging.ready', { profileId: 1 });
  await tick();
  const frames = s.socket.calls.filter(([event]) => event === 'message.read');
  assert.ok(frames.length >= 2);
  assert.ok(frames.every(([, body]) => body.ids.length === 1));
  s.connection.stop();
});
test('stopped channels ignore reconnects and late presence/typing events', async () => {
  let seen = 0;
  const s = setup({
    onPresence: () => {
      seen++;
    },
    onTyping: () => {
      seen++;
    },
  });
  s.connection.stop();
  s.socket.fire('messaging.ready', { profileId: 1 });
  s.socket.fire('presence.changed', { profileId: 2, online: true });
  await tick();
  assert.equal(seen, 0);
  assert.equal(s.syncs(), 0);
});
test('a server-side disconnect revalidates the session and reconnects without sending stale frames', async () => {
  const s = setup();
  s.socket.connected = false;
  s.socket.fire('disconnect', 'io server disconnect');
  await tick();
  assert.equal(s.syncs(), 1);
  assert.equal(s.socket.connects, 2);
  assert.equal(s.socket.calls.length, 0);
  s.connection.stop();
});
test('read visibility needs half the message, active focus and a full dwell', () => {
  let active = true,
    callback;
  const read = [];
  const tracker = createReadTracker({
    active: () => active,
    onRead: (ids) => read.push(...ids),
    schedule: (fn) => {
      callback = fn;
      return 1;
    },
    cancel: () => {
      callback = undefined;
    },
  });
  tracker.intersect(id, 0.49);
  assert.equal(callback, undefined);
  tracker.intersect(id, 0.5);
  active = false;
  tracker.refresh();
  assert.equal(callback, undefined);
  active = true;
  tracker.refresh();
  callback();
  assert.deepEqual(read, [id]);
  tracker.stop();
});
test('unmount and leaving the viewport cancel read timers', () => {
  let callback;
  const tracker = createReadTracker({
    active: () => true,
    onRead: () => assert.fail('hidden message read'),
    schedule: (fn) => {
      callback = fn;
      return 1;
    },
    cancel: () => {
      callback = undefined;
    },
  });
  tracker.intersect(id, 1);
  tracker.intersect(id, 0);
  assert.equal(callback, undefined);
  tracker.intersect(id, 1);
  tracker.stop();
  assert.equal(callback, undefined);
});
