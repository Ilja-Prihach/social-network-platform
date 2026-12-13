'use client';
import { useRef, useState } from 'react';
import { deleteMessage, editMessage, type Message } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { useMessagingRealtime } from '../realtime/MessagingRealtimeProvider';
import { applyMessageChange } from './applyMessageChange';

type Edit = { id: string; text: string; version: number };
export function useMessageActions(actor: string, conversationId: string) {
  const { client, current, request } = useMessagingAccess(actor);
  const { retry, state } = useMessagingRealtime();
  const [editing, setEditing] = useState<Edit | null>(null);
  const [removing, setRemoving] = useState<{ id: string; scope: 'self' | 'everyone' } | null>(null);
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState<unknown>(null);
  const key = ['messaging', actor, 'history', conversationId];
  const refresh = () => {
    retry();
    if (state !== 'connected') void client.invalidateQueries({ queryKey: ['messaging', actor] });
  };
  const run = async (id: string, operation: () => Promise<Message | null>) => {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setError(null);
    try {
      const message = await request(operation);
      if (current() !== actor) return;
      await applyMessageChange(client, key, id, message, () => current() === actor);
      if (current() !== actor) return;
      setEditing(null);
      client.removeQueries({ queryKey: ['messaging', actor, 'link-preview', conversationId, id] });
      void client.invalidateQueries({ queryKey: ['messaging', actor, 'search'] });
      setRemoving(null);
      refresh();
    } catch (cause) {
      if (current() !== actor) return;
      setError(cause);
      await client.invalidateQueries({ queryKey: key, exact: true });
    } finally {
      locked.current = false;
      setPending(false);
    }
  };
  return {
    editing,
    removing,
    pending,
    error,
    beginEdit: (message: Message) => {
      if (locked.current || message.text === null || message.deletedAt) return;
      setEditing({ id: message.id, text: message.text, version: message.version });
      setRemoving(null);
      setError(null);
    },
    changeEdit: (text: string) => setEditing((previous) => previous && { ...previous, text }),
    rebase: (message: Message) => {
      setEditing((previous) =>
        previous?.id === message.id ? { ...previous, version: message.version } : previous,
      );
      setError(null);
    },
    cancel: () => {
      if (!locked.current) {
        setEditing(null);
        setRemoving(null);
        setError(null);
      }
    },
    askDelete: (id: string, scope: 'self' | 'everyone') => {
      if (locked.current) return;
      setRemoving({ id, scope });
      setEditing(null);
      setError(null);
    },
    save: () =>
      editing
        ? run(editing.id, () =>
            editMessage(actor, conversationId, editing.id, {
              text: editing.text,
              expectedVersion: editing.version,
            }),
          )
        : Promise.resolve(),
    confirmDelete: () =>
      removing
        ? run(removing.id, async () => {
            return deleteMessage(actor, conversationId, removing.id, removing.scope);
          })
        : Promise.resolve(),
  };
}
