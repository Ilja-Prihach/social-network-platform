'use client';
import { useRef, useState } from 'react';
import { forwardMessage, type Message } from '@/entities/message';
import { isApiError } from '@/shared/api/types';
import { useMessagingAccess } from './useMessagingAccess';
import { useMessagingRealtime } from '../realtime/MessagingRealtimeProvider';
import { forwardAttempt, type ForwardAttempt } from './forwardState';
export function useForwardMessage(actor: string) {
  const { client, current, request } = useMessagingAccess(actor),
    realtime = useMessagingRealtime();
  const [source, setSource] = useState<Message | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState<ForwardAttempt | null>(null);
  const locked = useRef(false);
  return {
    source,
    pending,
    error,
    attempt,
    start: (message: Message) => {
      if (locked.current || message.deletedAt) return;
      if (attempt?.messageId !== message.id) setAttempt(null);
      setError(null);
      setSource(message);
    },
    close: () => {
      if (!locked.current) setSource(null);
    },
    send: async (conversationId: string) => {
      if (locked.current || !source) return false;
      locked.current = true;
      setPending(true);
      setError(null);
      try {
        const next = forwardAttempt(attempt, source.id, conversationId, () => crypto.randomUUID());
        setAttempt(next);
        await request(() =>
          forwardMessage(actor, next.conversationId, {
            messageId: next.messageId,
            clientMessageId: next.clientMessageId,
          }),
        );
        if (current() !== actor) return false;
        setAttempt(null);
        setSource(null);
        realtime.retry();
        if (realtime.state !== 'connected')
          void client.invalidateQueries({ queryKey: ['messaging', actor] });
        return true;
      } catch (cause) {
        if (current() === actor) {
          setError(cause);
          if (isApiError(cause) && [400, 404, 409].includes(cause.status)) setAttempt(null);
        }
        return false;
      } finally {
        locked.current = false;
        setPending(false);
      }
    },
  };
}
