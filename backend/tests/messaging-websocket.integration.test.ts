import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { SESSION_ORIGIN } from '../src/modules/identity/session-http';
import { SessionsService } from '../src/modules/identity/sessions.service';
import { MessagingEventsService } from '../src/modules/messaging/messaging-events.service';
import { MessagingGateway } from '../src/modules/messaging/messaging.gateway';
import { MessagingPresenceService } from '../src/modules/messaging/messaging-presence.service';
import { MessagingReceiptsService } from '../src/modules/messaging/messaging-receipts.service';
import { PublicHttpError } from '../src/shared/public-http-error';

const origin = 'http://localhost:3000';
const actors = [1, 2, 3].map((profileId) => ({
  profileId, userId: randomUUID(), secret: randomBytes(32).toString('base64url'),
}));
const conversationId = randomUUID();
const messageId = randomUUID();
interface Ack { ok: boolean; items?: { profileId: number; online: boolean }[]; error?: { code: string; message: string } }
interface Frame { type: string; data: Record<string, unknown> }

function next<T>(socket: Socket, type: string, timeout = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(type, listener); reject(new Error(`Missing ${type}`)); }, timeout);
    function listener(data: T) { clearTimeout(timer); resolve(data); }
    socket.once(type, listener);
  });
}
function ack(socket: Socket, type: string, body: unknown): Promise<Ack> {
  return new Promise((resolve, reject) => {
    socket.timeout(3000).emit(type, body, (error: Error | null, result: Ack) => {
      if (error) reject(error); else resolve(result);
    });
  });
}

// Real Nest dispatch and Socket.IO transport; injected seams isolate this protocol suite from
// database migrations. SQL receipt ownership/atomicity have their own integration suite.
test('messaging WebSocket authenticates before frames and scopes ephemeral events', async (t) => {
  const revoked = new Set<string>();
  const hidden = new Set([99]);
  const received: { actorId: string; ids: string[]; read: boolean }[] = [];
  let authBarrier: Promise<void> | undefined;
  let afterSnapshot: (() => Promise<void>) | undefined;
  const revocations = new Map<string, Set<() => void>>();
  let storageFailure = false;
  let appClosed = false;
  const events = new MessagingEventsService();
  const sessions = {
    subscribeRevocation(actorId: string, listener: () => void) {
      const group = revocations.get(actorId) ?? new Set<() => void>();
      group.add(listener); revocations.set(actorId, group);
      return () => {group.delete(listener);if (!group.size) revocations.delete(actorId);};
    },
    async me(secret?: string) {
      await authBarrier;
      const actor = actors.find((item) => item.secret === secret);
      if (!actor || revoked.has(actor.secret))
        throw new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication is required');
      await afterSnapshot?.();
      return actor;
    },
  };
  const receipts = {
    async receive(actorId: string, ids: string[], read: boolean) {
      if (storageFailure) throw new Error('private database connection detail');
      if (actorId !== actors[1].userId || ids.some((id) => id !== messageId))
        throw new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
      received.push({ actorId, ids, read });
    },
    async peers(actorId: string, id: string) {
      if (id !== conversationId || !actors.slice(0, 2).some((item) => item.userId === actorId))
        throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      const peer = actors.slice(0, 2).find((item) => item.userId !== actorId)!;
      return [{ accountId: peer.userId, profileId: peer.profileId }];
    },
  };
  const database = { pool: { async query(_sql: string, [ids]: [number[]]) {
    return { rows: ids.filter((id) => !hidden.has(id)).map((profileId) => ({ profileId })) };
  } } };
  @Module({ providers: [
    MessagingGateway, MessagingPresenceService,
    { provide: SESSION_ORIGIN, useValue: origin },
    { provide: DatabaseService, useValue: database },
    { provide: SessionsService, useValue: sessions },
    { provide: MessagingReceiptsService, useValue: receipts },
    { provide: MessagingEventsService, useValue: events },
  ] })
  class TestModule {}
  const app = await NestFactory.create(TestModule, { logger: false });
  const sockets: Socket[] = [];
  const frames = new Map<Socket, Frame[]>();
  await app.listen(0, '127.0.0.1');
  const host = await app.getUrl();
  function client(actor = actors[0], options: { origin?: string; cookie?: string; viewer?: string; query?: Record<string, string> } = {}) {
    const socket = io(host, {
      path: '/api/v1/messaging/socket', addTrailingSlash: false, transports: ['websocket'], reconnection: false,
      autoConnect: false, auth: { expectedViewer: options.viewer ?? actor.userId },
      query: options.query,
      extraHeaders: { Origin: options.origin ?? origin, Cookie: options.cookie ?? `session=${actor.secret}` },
    });
    sockets.push(socket);
    frames.set(socket, []);
    socket.onAny((type: string, data: Record<string, unknown>) => frames.get(socket)!.push({ type, data }));
    return socket;
  }
  async function connect(actor = actors[0]) {
    const socket = client(actor);
    const ready = next(socket, 'messaging.ready');
    const catchUp = next(socket, 'messaging.changed');
    socket.connect();
    assert.deepEqual(await ready, { profileId: actor.profileId });
    assert.deepEqual(await catchUp, {});
    assert.equal(socket.io.engine.transport.name, 'websocket');
    return socket;
  }
  async function close(socket: Socket) {
    socket.disconnect();
    // Watch ACK provides a deterministic round trip after disconnect processing where needed.
    await delay(20);
  }
  try {
    await t.test('rejects origin/cookie/viewer/query mismatches before buffered private frames', async () => {
      for (const options of [
        { origin: 'https://other.example' }, { origin: '' }, { cookie: '' },
        { cookie: 'session=bad' }, { viewer: actors[1].userId },
        { query: { token: 'not-accepted' } },
      ]) {
        const socket = client(actors[0], options);
        const rejected = next<Error>(socket, 'connect_error');
        socket.emit('message.read', { ids: [messageId] });
        socket.connect();
        assert.equal((await rejected).message, 'Messaging connection rejected');
        assert.deepEqual(frames.get(socket), []);
        socket.disconnect();
      }
      assert.deepEqual(received, []);
    });
    await t.test('reset during the final authentication read prevents a stale connection', async () => {
      let snapshot!: () => void, release!: () => void;
      const reached = new Promise<void>(done => {snapshot = done;});
      const gate = new Promise<void>(done => {release = done;});
      afterSnapshot = async () => {snapshot(); await gate;};
      const socket = client(actors[0]);
      const rejected = next<Error>(socket, 'connect_error');
      socket.connect();
      try {
        await reached;
        revoked.add(actors[0].secret);
        for (const listener of [...(revocations.get(actors[0].userId) ?? [])]) listener();
        release();
        await rejected;
        assert.deepEqual(frames.get(socket), []);
        assert.equal(revocations.has(actors[0].userId), false);
      } finally {release();afterSnapshot = undefined;revoked.delete(actors[0].secret);socket.disconnect();}
    });
    await t.test('asynchronous authentication cannot dispatch early buffered frames', async () => {
      let release!: () => void;
      authBarrier = new Promise((resolve) => { release = resolve; });
      const socket = client(actors[1]);
      const ready = next(socket, 'messaging.ready');
      const response = ack(socket, 'message.delivered', { ids: [messageId] });
      socket.connect();
      await delay(60);
      assert.deepEqual(received, []);
      assert.deepEqual(frames.get(socket), []);
      release();
      authBarrier = undefined;
      await ready;
      assert.deepEqual(await response, { ok: true });
      assert.deepEqual(received.pop(), { actorId: actors[1].userId, ids: [messageId], read: false });
      await close(socket);

      authBarrier = new Promise((resolve) => { release = resolve; });
      const malicious = client(actors[1]);
      const rejected = next(malicious, 'disconnect');
      malicious.connect();
      malicious.io.engine.once('open', () => {
        // Bypass the namespace buffer: an early raw packet must never reach Nest handlers.
        malicious.io.engine.write(`2["message.read",{"ids":["${messageId}"]}]`);
      });
      await rejected;
      release();
      authBarrier = undefined;
      await delay(20);
      assert.deepEqual(frames.get(malicious), []);
      assert.deepEqual(received, []);
      malicious.disconnect();
    });
    await t.test('hints are actor scoped and reconnect supplies catch-up invalidation', async () => {
      const a = await connect(); const b = await connect(actors[1]);
      assert.ok(frames.get(a)!.some((frame) => frame.type === 'messaging.changed' && !Object.keys(frame.data).length));
      frames.set(a, []); frames.set(b, []);
      const hint = next(a, 'messaging.changed');
      events.changed([actors[0].userId], conversationId);
      assert.deepEqual(await hint, { conversationId });
      assert.deepEqual(frames.get(b), []);
      await close(a); await close(b);
      const reconnected = await connect();
      assert.deepEqual(frames.get(reconnected)!.map((frame) => frame.type), ['messaging.ready', 'messaging.changed']);
      await close(reconnected);
    });
    await t.test('receipts validate entire envelope and bind actor to the cookie', async () => {
      const socket = await connect(actors[1]);
      for (const body of [ { ids: [] }, { ids: [messageId], actorId: actors[0].userId },
        { ids: [messageId, 'bad'] }, { ids: Array(101).fill(messageId) } ]) {
        const response = await ack(socket, 'message.read', body);
        assert.equal(response.error?.code, 'VALIDATION_ERROR');
      }
      assert.deepEqual(received, []);
      assert.equal((await ack(socket, 'message.delivered', { ids: [randomUUID()] })).error?.code, 'MESSAGE_NOT_FOUND');
      assert.deepEqual(await ack(socket, 'message.read', { ids: [messageId, messageId] }), { ok: true });
      assert.deepEqual(received.pop(), { actorId: actors[1].userId, ids: [messageId], read: true });
      storageFailure = true;
      try {
        assert.deepEqual(await ack(socket, 'message.read', { ids: [messageId] }),
          { ok: false, error: { code: 'MESSAGING_FAILED', message: 'Messaging request failed' } });
      } finally { storageFailure = false; }
      await close(socket);
    });
    await t.test('presence replaces watches, omits unavailable profiles, and counts all tabs', async () => {
      const watcher = await connect(actors[2]);
      for (const body of [{ profileIds: [1], actorId: actors[0].userId }, { profileIds: [0] },
        { profileIds: ['1'] }, { profileIds: Array(101).fill(1) }])
        assert.equal((await ack(watcher, 'presence.watch', body)).error?.code, 'VALIDATION_ERROR');
      assert.deepEqual(await ack(watcher, 'presence.watch', { profileIds: [1, 99] }),
        { ok: true, items: [{ profileId: 1, online: false }] });
      const online = next(watcher, 'presence.changed');
      const one = await connect();
      assert.deepEqual(await online, { profileId: 1, online: true });
      const two = await connect();
      await close(one);
      assert.deepEqual(await ack(watcher, 'presence.watch', { profileIds: [1] }),
        { ok: true, items: [{ profileId: 1, online: true }] });
      const offline = next(watcher, 'presence.changed');
      await close(two);
      assert.deepEqual(await offline, { profileId: 1, online: false });
      assert.deepEqual(await ack(watcher, 'presence.watch', { profileIds: [] }), { ok: true, items: [] });
      frames.set(watcher, []);
      const third = await connect();
      await close(third);
      assert.deepEqual(frames.get(watcher), []);
      await close(watcher);
    });
    await t.test('typing reaches only the participant peer, expires, and stops on last-tab disconnect', async () => {
      const a = await connect(); const a2 = await connect();
      for (const body of [{ conversationId, typing: 'true' }, { conversationId, typing: true, profileId: 2 }])
        assert.equal((await ack(a, 'typing.set', body)).error?.code, 'VALIDATION_ERROR');
      const b = await connect(actors[1]); const stranger = await connect(actors[2]);
      frames.set(a, []); frames.set(a2, []); frames.set(b, []); frames.set(stranger, []);
      assert.equal((await ack(stranger, 'typing.set', { conversationId, typing: true })).error?.code, 'CONVERSATION_NOT_FOUND');
      const started = next<Record<string, unknown>>(b, 'typing.changed');
      assert.deepEqual(await ack(a, 'typing.set', { conversationId, typing: true }), { ok: true });
      const frame = await started;
      assert.deepEqual(Object.keys(frame).sort(), ['conversationId', 'expiresAt', 'profileId', 'typing']);
      assert.equal(frame.profileId, 1); assert.equal(frame.typing, true);
      assert.ok(Number(frame.expiresAt) > Date.now());
      assert.deepEqual(frames.get(a), []); assert.deepEqual(frames.get(a2), []); assert.deepEqual(frames.get(stranger), []);
      const expired = next<Record<string, unknown>>(b, 'typing.changed', 6500);
      assert.equal((await expired).typing, false);
      await ack(a, 'typing.set', { conversationId, typing: true });
      await ack(a2, 'typing.set', { conversationId, typing: true });
      frames.set(b, []);
      await close(a);
      assert.equal(frames.get(b)!.some((item) => item.data.typing === false), false);
      const stopped = next<Record<string, unknown>>(b, 'typing.changed');
      await close(a2);
      assert.deepEqual(await stopped, { conversationId, profileId: 1, typing: false, expiresAt: 0 });
      await close(b); await close(stranger);
    });
    await t.test('revocation closes mutable frames and periodic idle recheck', async () => {
      const active = await connect(actors[1]);
      revoked.add(actors[1].secret);
      const disconnected = next(active, 'disconnect');
      active.emit('message.read', { ids: [messageId] });
      await disconnected;
      assert.deepEqual(received, []);
      revoked.delete(actors[1].secret);
      const idle = await connect(actors[1]);
      const ended = next(idle, 'disconnect', 32_000);
      revoked.add(actors[1].secret);
      await ended;
      revoked.delete(actors[1].secret);
    });
    await t.test('per-actor connection cap releases reservations on disconnect', async () => {
      const tabs: Socket[] = [];
      for (let i = 0; i < 10; i++) tabs.push(await connect());
      const overflow = client();
      const rejected = next<Error>(overflow, 'connect_error'); overflow.connect();
      assert.equal((await rejected).message, 'Messaging connection rejected');
      await close(tabs.pop()!);
      const replacement = await connect();
      for (const tab of [...tabs, replacement]) await close(tab);
      overflow.disconnect();
    });
    await t.test('oversized transport payload and excessive frames close the connection', async () => {
      const large = await connect();
      const closed = next(large, 'disconnect');
      large.emit('typing.set', { conversationId, typing: true, padding: 'x'.repeat(17000) });
      await closed;
      const rapid = await connect();
      const limited = next(rapid, 'disconnect');
      for (let i = 0; i < 61; i++) rapid.emit('unused.frame', {});
      await limited;
    });
    await t.test('shutdown disconnects clients and releases active presence and typing', async () => {
      const a = await connect(); const b = await connect(actors[1]);
      await ack(b, 'presence.watch', { profileIds: [1] });
      await ack(a, 'typing.set', { conversationId, typing: true });
      const ended = next(b, 'disconnect');
      await app.close();
      appClosed = true;
      await ended;
      assert.equal(app.get(MessagingPresenceService).online(1), false);
    });
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (!appClosed) await app.close();
  }
});
