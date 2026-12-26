import { Inject } from '@nestjs/common';
import type { BeforeApplicationShutdown } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PublicHttpError } from '../../shared/public-http-error';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from '../identity/session-http';
import { SessionsService } from '../identity/sessions.service';
import { MessagingEventsService } from './messaging-events.service';
import { MessagingPresenceService } from './messaging-presence.service';
import { MessagingReceiptsService } from './messaging-receipts.service';
import { messagingId } from './messaging.validation';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the messaging parameters');
const unauthenticated = () => new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication is required');
const limited = () => new PublicHttpError(429, 'RATE_LIMITED', 'Too many messaging requests');

type Result = { ok: true; items?: { profileId: number; online: boolean }[] } |
  { ok: false; error: { code: string; message: string } };
interface Connection {
  actorId: string;
  profileId: number;
  secret: string;
  socket: Socket;
  active: boolean;
  unsubscribe?: () => void;
  unsubscribeRevocation?: () => void;
  timer?: ReturnType<typeof setInterval>;
  queue: Promise<unknown>;
  window: number;
  frames: number;
}
interface Typing {
  conversationId: string;
  actorId: string;
  profileId: number;
  peerIds: string[];
  sockets: Map<string, number>;
  timer?: ReturnType<typeof setTimeout>;
}

function fields(body: unknown, keys: string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const value = body as Record<string, unknown>;
  if (Object.keys(value).length !== keys.length || Object.keys(value).some((key) => !keys.includes(key)))
    throw invalid();
  return value;
}

function receiptIds(body: unknown): string[] {
  const { ids } = fields(body, ['ids']);
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) throw invalid();
  return [...new Set(ids.map(messagingId))];
}

function profiles(body: unknown): number[] {
  const { profileIds } = fields(body, ['profileIds']);
  if (!Array.isArray(profileIds) || profileIds.length > 100 || profileIds.some((id) =>
    !Number.isSafeInteger(id) || id < 1 || id > 2147483647)) throw invalid();
  return [...new Set(profileIds)] as number[];
}

@WebSocketGateway({
  path: '/api/v1/messaging/socket',
  addTrailingSlash: false,
  transports: ['websocket'],
  maxHttpBufferSize: 16 * 1024,
  pingInterval: 15_000,
  pingTimeout: 10_000,
  perMessageDeflate: false,
})
export class MessagingGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect,
  BeforeApplicationShutdown {
  private readonly connections = new Map<string, Connection>();
  private readonly typing = new Map<string, Typing>();
  private closing = false;
  private typingRevision = 0;

  constructor(
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string,
    private readonly receipts: MessagingReceiptsService,
    private readonly events: MessagingEventsService,
    private readonly presence: MessagingPresenceService,
  ) {}

  afterInit(server: Server): void {
    // Namespace middleware finishes before Nest can dispatch even an immediately buffered frame.
    server.use((socket, next) => {
      void this.authenticate(socket).then(() => next()).catch(() => {
        next(new Error('Messaging connection rejected'));
      });
    });
  }

  private async authenticate(socket: Socket): Promise<void> {
    if (this.closing || socket.handshake.headers.origin !== this.origin) throw unauthenticated();
    const auth = fields(socket.handshake.auth, ['expectedViewer']);
    if (typeof auth.expectedViewer !== 'string' || !uuid.test(auth.expectedViewer)) throw unauthenticated();
    // Credentials are accepted only in the HttpOnly cookie, never URL parameters or auth payload.
    if (Object.keys(socket.handshake.query).some((key) => !['EIO', 'transport', 't', 'b64'].includes(key)))
      throw unauthenticated();
    const secret = readSessionSecret(socket.handshake.headers.cookie, sessionCookieName(this.origin));
    if (!secret) throw unauthenticated();
    let revoked = false;
    // Subscribe before the final session read: a reset may commit while it is in flight.
    const unsubscribe = this.sessions.subscribeRevocation(auth.expectedViewer, () => {
      revoked = true;
      socket.disconnect(true);
      this.handleDisconnect(socket);
    });
    socket.conn.once('close', unsubscribe);
    try {
      const viewer = await this.sessions.me(secret);
      if (revoked || viewer.userId !== auth.expectedViewer || this.closing || socket.conn.readyState !== 'open')
        throw unauthenticated();
      if (this.connections.size >= 1000 || [...this.connections.values()].filter((item) =>
        item.actorId === viewer.userId).length >= 10) throw limited();
      this.connections.set(socket.id, {
        actorId: viewer.userId, profileId: viewer.profileId, secret, socket, active: false,
        unsubscribeRevocation: unsubscribe, queue: Promise.resolve(), window: Date.now(), frames: 0,
      });
      socket.once('disconnect', () => this.handleDisconnect(socket));
      socket.conn.once('close', () => this.handleDisconnect(socket));
    } catch (error) {
      unsubscribe();
      throw error;
    }
  }

  handleConnection(socket: Socket): void {
    const connection = this.connections.get(socket.id);
    if (!connection || this.closing) { socket.disconnect(true); return; }
    connection.active = true;
    socket.use((packet, next) => {
      if (Date.now() - connection.window >= 10_000) {
        connection.window = Date.now(); connection.frames = 0;
      }
      if (++connection.frames > 60) {
        const ack: unknown = packet.at(-1);
        if (typeof ack === 'function') ack(this.failure(limited()));
        socket.disconnect(true);
        return;
      }
      next();
    });
    connection.unsubscribe = this.events.subscribe(connection.actorId, (hint) => {
      this.typingRevision++;
      if(hint.conversationId)for(const [key,state] of this.typing){if(state.conversationId===hint.conversationId){state.sockets.clear();this.expireTyping(key,state);}}
      if (socket.connected) socket.emit('messaging.changed', hint);
    });
    connection.timer = setInterval(() => {
      void this.recheck(connection).catch(() => socket.disconnect(true));
    }, 30_000);
    connection.timer.unref();
    this.presence.connected(connection.profileId);
    socket.emit('messaging.ready', { profileId: connection.profileId });
    // Reconnect is an invalidation boundary: HTTP catches all missed persisted data.
    socket.emit('messaging.changed', {});
  }

  private async recheck(connection: Connection): Promise<void> {
    if (this.closing || this.connections.get(connection.socket.id) !== connection || !connection.socket.connected)
      throw unauthenticated();
    const actor = await this.sessions.me(connection.secret);
    if (actor.userId !== connection.actorId || actor.profileId !== connection.profileId)
      throw unauthenticated();
    if (this.connections.get(connection.socket.id) !== connection || !connection.socket.connected)
      throw unauthenticated();
  }

  private failure(error: unknown): Result {
    if (error instanceof PublicHttpError) {
      const body = error.getResponse() as { error: { code: string; message: string } };
      return { ok: false, error: { code: body.error.code, message: body.error.message } };
    }
    return { ok: false, error: { code: 'MESSAGING_FAILED', message: 'Messaging request failed' } };
  }

  private frame(socket: Socket, action: (connection: Connection) => Promise<Result>): Promise<Result> {
    const connection = this.connections.get(socket.id);
    if (!connection?.active) return Promise.resolve(this.failure(unauthenticated()));
    const result = connection.queue.then(async () => {
      try {
        try { await this.recheck(connection); }
        catch { socket.disconnect(true); throw unauthenticated(); }
        return await action(connection);
      } catch (error) { return this.failure(error); }
    });
    connection.queue = result;
    return result;
  }

  @SubscribeMessage('message.delivered')
  delivered(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Result> {
    return this.frame(socket, async (actor) => {
      await this.receipts.receive(actor.actorId, receiptIds(body), false);
      return { ok: true };
    });
  }

  @SubscribeMessage('message.read')
  read(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Result> {
    return this.frame(socket, async (actor) => {
      await this.receipts.receive(actor.actorId, receiptIds(body), true);
      return { ok: true };
    });
  }

  @SubscribeMessage('presence.watch')
  watch(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Result> {
    return this.frame(socket, async () => {
      const items = await this.presence.watch(socket.id, profiles(body), (item) => {
        if (socket.connected) socket.emit('presence.changed', item);
      });
      if (!socket.connected) this.presence.unwatch(socket.id);
      return { ok: true, items };
    });
  }

  @SubscribeMessage('typing.set')
  setTyping(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Result> {
    return this.frame(socket, async (actor) => {
      const input = fields(body, ['conversationId', 'typing']);
      const conversationId = messagingId(input.conversationId);
      if (typeof input.typing !== 'boolean') throw invalid();
      const revision=this.typingRevision;
      const peers = await this.receipts.peers(actor.actorId, conversationId);
      if(revision!==this.typingRevision)throw invalid();
      if (!socket.connected) throw unauthenticated();
      const key = `${conversationId}:${actor.actorId}`;
      let state = this.typing.get(key);
      if (input.typing) {
        if (!state && [...this.typing.values()].filter((item) => item.sockets.has(socket.id)).length >= 10)
          throw limited();
        if (!state) {
          state = { conversationId, actorId: actor.actorId, profileId: actor.profileId,
            peerIds: peers.map(peer=>peer.accountId), sockets: new Map() };
          this.typing.set(key, state);
        }
        state.sockets.set(socket.id, Date.now() + 5000);
        this.publishTyping(state);
        this.scheduleTyping(key, state);
      } else if (state) {
        state.sockets.delete(socket.id);
        this.expireTyping(key, state);
      }
      return { ok: true };
    });
  }

  private publishTyping(state: Typing): void {
    const expiresAt = Math.max(0, ...state.sockets.values());
    for (const connection of this.connections.values()) {
      if (connection.active && state.peerIds.includes(connection.actorId) && connection.socket.connected)
        connection.socket.emit('typing.changed', {
          conversationId: state.conversationId, profileId: state.profileId,
          typing: state.sockets.size > 0, expiresAt,
        });
    }
  }

  private scheduleTyping(key: string, state: Typing): void {
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => this.expireTyping(key, state),
      Math.max(1, Math.min(...state.sockets.values()) - Date.now()));
    state.timer.unref();
  }

  private expireTyping(key: string, state: Typing): void {
    for (const [id, expires] of state.sockets) if (expires <= Date.now()) state.sockets.delete(id);
    if (!state.sockets.size) {
      if (state.timer) clearTimeout(state.timer);
      this.typing.delete(key);
      this.publishTyping(state);
    } else this.scheduleTyping(key, state);
  }

  handleDisconnect(socket: Socket): void {
    const connection = this.connections.get(socket.id);
    if (!connection) return;
    this.connections.delete(socket.id);
    if (connection.timer) clearInterval(connection.timer);
    connection.unsubscribe?.();
    connection.unsubscribeRevocation?.();
    this.presence.unwatch(socket.id);
    if (connection.active) this.presence.disconnected(connection.profileId);
    for (const [key, state] of this.typing) {
      if (state.sockets.delete(socket.id)) this.expireTyping(key, state);
    }
  }

  beforeApplicationShutdown(): void {
    this.closing = true;
    for (const connection of [...this.connections.values()]) {
      connection.socket.disconnect(true);
      this.handleDisconnect(connection.socket);
    }
    for (const state of this.typing.values()) if (state.timer) clearTimeout(state.timer);
    this.typing.clear();
  }
}
