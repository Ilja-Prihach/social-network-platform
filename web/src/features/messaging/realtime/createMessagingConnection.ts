import type { Socket } from 'socket.io-client';

export type RealtimeState = 'connecting' | 'connected' | 'recovering' | 'offline';
export type Presence = { profileId: number; online: boolean };
export type Typing = {
  conversationId: string;
  profileId: number;
  typing: boolean;
  expiresAt: number;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function createMessagingConnection(options: {
  socket: Pick<Socket, 'on' | 'off' | 'connect' | 'disconnect' | 'timeout' | 'connected'>;
  actor: string;
  profileId: number;
  current: () => string | undefined;
  loadPending: () => Promise<{ id: string }[]>;
  refresh: () => Promise<void>;
  onState: (state: RealtimeState) => void;
  onPresence: (value: Presence) => void;
  onTyping: (value: Typing) => void;
  onSessionInvalid: () => void;
  pause?: (ms: number) => Promise<void>;
}) {
  const { socket } = options;
  let stopped = false,
    ready = false,
    syncing = false,
    dirty = false,
    reading = false;
  let forcedReconnects = 0;
  let watchIds: number[] = [],
    watchTimer: ReturnType<typeof setTimeout> | undefined,
    retryTimer: ReturnType<typeof setTimeout> | undefined;
  let outbound: Promise<unknown> = Promise.resolve();
  const reads = new Set<string>();
  const active = () => !stopped && options.current() === options.actor;
  const pause =
    options.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const sessionError = (code: unknown) =>
    typeof code === 'string' && ['UNAUTHENTICATED', 'VIEWER_MISMATCH'].includes(code);
  const invalidate = () => {
    if (!active()) return;
    options.onSessionInvalid();
    stop();
  };
  const rpc = (event: string, body: unknown): Promise<Record<string, unknown>> => {
    const next = outbound
      .catch(() => {})
      .then(async () => {
        await pause(210);
        if (!active() || !ready || !socket.connected) throw new Error('Realtime is offline');
        const ack: unknown = await socket.timeout(5000).emitWithAck(event, body);
        if (!active()) throw new Error('Account changed');
        if (!object(ack) || ack.ok !== true) {
          const code = object(ack) && object(ack.error) ? ack.error.code : undefined;
          if (sessionError(code)) invalidate();
          throw Object.assign(new Error('Realtime request failed'), { code });
        }
        return ack;
      });
    outbound = next;
    return next;
  };
  const retry = () => {
    if (!active() || retryTimer) return;
    options.onState(ready ? 'recovering' : 'offline');
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (active() && ready) {
        kick();
        void flushReads();
        void watch();
      }
    }, 10_000);
  };
  async function flushReads() {
    if (reading || !ready || !active()) return;
    reading = true;
    try {
      while (reads.size && active() && ready) {
        const ids = [...reads].slice(0, 100);
        await rpc('message.read', { ids });
        if (!active()) return;
        for (const id of ids) reads.delete(id);
      }
    } catch {
      retry();
    } finally {
      reading = false;
    }
  }
  async function synchronize() {
    if (syncing || !ready || !active()) return;
    syncing = true;
    try {
      do {
        dirty = false;
        let more = true;
        while (more && active() && ready) {
          const batch = await options.loadPending();
          if (!active() || !ready) return;
          const ids = [...new Set(batch.map((item) => item.id).filter((id) => uuid.test(id)))];
          if (ids.length) await rpc('message.delivered', { ids: ids.slice(0, 100) });
          more = batch.length === 30;
        }
        if (!active() || !ready) return;
        await options.refresh();
      } while (dirty && active() && ready);
      if (active()) options.onState('connected');
    } catch {
      retry();
    } finally {
      syncing = false;
    }
  }
  function kick() {
    if (!active()) return;
    dirty = true;
    void synchronize();
  }
  async function watch() {
    if (!ready || !active()) return;
    try {
      const ack = await rpc('presence.watch', { profileIds: watchIds });
      if (Array.isArray(ack.items)) for (const item of ack.items) presence(item);
    } catch {
      retry();
    }
  }
  function presence(value: unknown) {
    if (
      active() &&
      ready &&
      object(value) &&
      Number.isSafeInteger(value.profileId) &&
      typeof value.online === 'boolean'
    )
      options.onPresence({ profileId: value.profileId as number, online: value.online });
  }
  function typing(value: unknown) {
    if (
      !active() ||
      !ready ||
      !object(value) ||
      typeof value.conversationId !== 'string' ||
      !uuid.test(value.conversationId) ||
      !Number.isSafeInteger(value.profileId) ||
      typeof value.typing !== 'boolean' ||
      typeof value.expiresAt !== 'number' ||
      !Number.isFinite(value.expiresAt)
    )
      return;
    options.onTyping(value as Typing);
  }
  const onReady = (value: unknown) => {
    if (!active()) return;
    if (!object(value) || value.profileId !== options.profileId) {
      invalidate();
      return;
    }
    ready = true;
    forcedReconnects = 0;
    options.onState('connected');
    kick();
    void flushReads();
    if (watchIds.length) void watch();
  };
  const disconnected = (reason?: unknown) => {
    ready = false;
    if (!active()) return;
    options.onState('offline');
    // Socket.IO does not automatically retry an explicit server disconnect.
    if (reason === 'io server disconnect' && forcedReconnects++ < 3)
      void (async () => {
        try {
          await options.refresh();
          await pause(1000);
          if (active()) socket.connect();
        } catch {
          retry();
        }
      })();
  };
  const connectError = (error: unknown) => {
    ready = false;
    const code = object(error) && object(error.data) ? error.data.code : undefined;
    if (sessionError(code)) invalidate();
    else if (active()) options.onState('recovering');
  };
  const changed = (value: unknown) => {
    if (value === undefined || object(value)) kick();
  };
  socket.on('messaging.ready', onReady);
  socket.on('messaging.changed', changed);
  socket.on('presence.changed', presence);
  socket.on('typing.changed', typing);
  socket.on('disconnect', disconnected);
  socket.on('connect_error', connectError);
  function stop() {
    if (stopped) return;
    stopped = true;
    ready = false;
    clearTimeout(retryTimer);
    clearTimeout(watchTimer);
    reads.clear();
    socket.off('messaging.ready', onReady);
    socket.off('messaging.changed', changed);
    socket.off('presence.changed', presence);
    socket.off('typing.changed', typing);
    socket.off('disconnect', disconnected);
    socket.off('connect_error', connectError);
    socket.disconnect();
  }
  socket.connect();
  return {
    stop,
    retry() {
      if (!active()) return;
      if (!socket.connected) socket.connect();
      else kick();
      void flushReads();
    },
    read(ids: string[]) {
      if (!active()) return;
      for (const id of ids) if (uuid.test(id)) reads.add(id);
      void flushReads();
    },
    watch(ids: number[]) {
      watchIds = [...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(-100);
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => {
        void watch();
      }, 100);
    },
    typing(conversationId: string, value: boolean) {
      if (!active() || !ready || !uuid.test(conversationId)) return;
      void rpc('typing.set', { conversationId, typing: value }).catch(() => {});
    },
  };
}
