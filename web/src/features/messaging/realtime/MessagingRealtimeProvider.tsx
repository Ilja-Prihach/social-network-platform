'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { getUndeliveredMessages, getMessageUnread, type MessagePage } from '@/entities/message';
import { useMessagingAccess } from '../model/useMessagingAccess';
import { activeGroupTypist } from './groupTyping';
import {
  createMessagingConnection,
  type RealtimeState,
  type Typing,
} from './createMessagingConnection';

type Connection = ReturnType<typeof createMessagingConnection>;
type RealtimeContext = {
  actor: string | null;
  state: RealtimeState;
  unread: number;
  identityReady: boolean;
  presences: Record<number, boolean>;
  typing: Record<string, Typing>;
  read: (ids: string[]) => void;
  setTyping: (id: string, value: boolean) => void;
  watch: (id: number) => () => void;
  retry: () => void;
  activeConversation: string | null;
  setActiveConversation: (id: string | null) => void;
};
const noop = () => {};
const Context = createContext<RealtimeContext>({
  actor: null,
  state: 'offline',
  unread: 0,
  identityReady: false,
  presences: {},
  typing: {},
  read: noop,
  setTyping: noop,
  watch: () => noop,
  retry: noop,
  activeConversation: null,
  setActiveConversation: noop,
});
export const useMessagingRealtime = () => useContext(Context);

export function MessagingRealtimeProvider({
  viewer,
  children,
}: {
  viewer: { userId: string; profileId: number } | null;
  children: ReactNode;
}) {
  const actor = viewer?.userId ?? '';
  const client = useQueryClient(),
    { current, request } = useMessagingAccess(actor);
  const profileId = viewer?.profileId;
  const connection = useRef<Connection | null>(null),
    watchers = useRef(new Map<number, number>());
  const [state, setState] = useState<RealtimeState>('connecting');
  const [unread, setUnread] = useState(0),
    [presences, setPresences] = useState<Record<number, boolean>>({});
  const [typing, setTypingState] = useState<Record<string, Typing>>({});
  const [identityReady, setIdentityReady] = useState(true);
  const [activeConversation, setActiveConversation] = useState<string | null>(null);
  useEffect(() => {
    if (!actor || !profileId) return;
    let stopped = false;
    const abort = new AbortController();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const typists = new Map<string,Typing>();
    const publishTyping=(conversation:string)=>setTypingState(previous=>{const next={...previous};const value=activeGroupTypist(typists.values(),conversation);if(value)next[conversation]=value;else delete next[conversation];return next;});
    const same = () => !stopped && current() === actor;
    const socket = io({
      path: '/api/v1/messaging/socket',
      addTrailingSlash: false,
      transports: ['websocket'],
      autoConnect: false,
      auth: { expectedViewer: actor },
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      timeout: 10_000,
    });
    const sync = async () => {
      if (!same()) return;
      // Preserve older pages; a pre-existing initial GET must finish before the fresh read.
      const queries = client
        .getQueryCache()
        .findAll({ queryKey: ['messaging', actor], type: 'active' });
      const inFlight = queries.filter((query) => query.state.fetchStatus === 'fetching');
      await Promise.all(
        inFlight.map((query) =>
          client.invalidateQueries(
            { queryKey: query.queryKey, exact: true },
            { cancelRefetch: false },
          ),
        ),
      );
      if (!same()) return;
      client.setQueryData<InfiniteData<MessagePage<unknown>>>(
        ['messaging', actor, 'list'],
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.slice(0, 1),
            pageParams: cached.pageParams.slice(0, 1),
          },
      );
      await client.invalidateQueries({ queryKey: ['messaging', actor] }, { cancelRefetch: false });
      if (!same()) return;
      const count = await request(() => getMessageUnread(actor, abort.signal));
      if (same()) setUnread(count.count);
    };
    const channel = createMessagingConnection({
      socket,
      actor,
      profileId,
      current,
      loadPending: async () =>
        (await request(() => getUndeliveredMessages(actor, abort.signal))).items,
      refresh: sync,
      onState: (value) => {
        if (same()) {
          setState(value);
          if (value !== 'connected') {
            setPresences({});
            setTypingState({});
            typists.clear();
            for (const timer of timers.values()) clearTimeout(timer);
            timers.clear();
          }
        }
      },
      onPresence: (value) => {
        if (same()) setPresences((previous) => ({ ...previous, [value.profileId]: value.online }));
      },
      onTyping: (value) => {
        if(!same()||value.profileId===profileId)return;
        const key=`${value.conversationId}:${value.profileId}`;
        clearTimeout(timers.get(key));
        if(value.typing){typists.set(key,value);timers.set(key,setTimeout(()=>{typists.delete(key);timers.delete(key);if(same())publishTyping(value.conversationId);},5000));}
        else{typists.delete(key);timers.delete(key);}
        publishTyping(value.conversationId);
      },
      onSessionInvalid: () => {
        if (!same()) return;
        void client.cancelQueries({ queryKey: ['messaging', actor] });
        client.removeQueries({ queryKey: ['messaging', actor] });
        void client.resetQueries({ queryKey: ['me'], exact: true });
      },
    });
    connection.current = channel;
    channel.watch([...watchers.current.keys()]);
    const focus = () => {
      if (!same()) return;
      setIdentityReady(false);
      void client
        .refetchQueries({ queryKey: ['me'], exact: true }, { cancelRefetch: false })
        .then(() => {
          if (same()) {
            setIdentityReady(true);
            channel.retry();
          }
        });
    };
    window.addEventListener('focus', focus);
    const online = () => channel.retry();
    window.addEventListener('online', online);
    return () => {
      stopped = true;
      abort.abort();
      connection.current = null;
      channel.stop();
      for (const timer of timers.values()) clearTimeout(timer);
      window.removeEventListener('focus', focus);
      window.removeEventListener('online', online);
    };
  }, [actor, client, profileId, current, request]);
  const watch = useCallback((id: number) => {
    watchers.current.set(id, (watchers.current.get(id) ?? 0) + 1);
    connection.current?.watch([...watchers.current.keys()]);
    return () => {
      const count = (watchers.current.get(id) ?? 1) - 1;
      if (count) watchers.current.set(id, count);
      else watchers.current.delete(id);
      connection.current?.watch([...watchers.current.keys()]);
    };
  }, []);
  const read = useCallback((ids: string[]) => connection.current?.read(ids), []);
  const setTyping = useCallback(
    (id: string, value: boolean) => connection.current?.typing(id, value),
    [],
  );
  const retry = useCallback(() => connection.current?.retry(), []);
  return (
    <Context.Provider
      value={{
        actor: viewer?.userId ?? null,
        state,
        unread,
        identityReady,
        presences,
        typing,
        watch,
        read,
        setTyping,
        retry,
        activeConversation,
        setActiveConversation,
      }}
    >
      {children}
    </Context.Provider>
  );
}
