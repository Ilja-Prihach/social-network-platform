import { baseApi } from '@/shared/api/baseApi';
import type { Conversation, Message, MessagePage } from '../model/types';

const root = '/api/v1/messaging';
const headers = (actor: string) => ({ 'X-Expected-Viewer': actor });
const page = (cursor: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : '');

export const getConversations = (actor: string, cursor: string | null, signal?: AbortSignal) =>
  baseApi<MessagePage<Conversation>>(`${root}/conversations${page(cursor)}`, {
    headers: headers(actor),
    signal,
  });
export const getConversation = (actor: string, id: string, signal?: AbortSignal) =>
  baseApi<Conversation>(`${root}/conversations/${encodeURIComponent(id)}`, {
    headers: headers(actor),
    signal,
  });
export const getMessages = (
  actor: string,
  id: string,
  cursor: string | null,
  signal?: AbortSignal,
) =>
  baseApi<MessagePage<Message>>(
    `${root}/conversations/${encodeURIComponent(id)}/messages${page(cursor)}`,
    { headers: headers(actor), signal },
  );
export const openConversation = (actor: string, profileId: number) =>
  baseApi<Conversation>(`${root}/direct`, {
    method: 'POST',
    headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
    body: { profileId },
  });
export const sendMessage = (actor: string, id: string, attempt: { id: string; text: string }) =>
  baseApi<Message>(`${root}/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
    body: { clientMessageId: attempt.id, text: attempt.text },
  });

export const getUndeliveredMessages = (actor: string, signal?: AbortSignal) =>
  baseApi<MessagePage<Message>>(`${root}/undelivered`, { headers: headers(actor), signal });
export const getMessageUnread = (actor: string, signal?: AbortSignal) =>
  baseApi<{ count: number }>(`${root}/unread`, { headers: headers(actor), signal });

export const editMessage = (
  actor: string,
  id: string,
  messageId: string,
  input: { text: string; expectedVersion: number },
) =>
  baseApi<Message>(
    `${root}/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'PATCH', headers: { ...headers(actor), 'X-CSRF-Protection': '1' }, body: input },
  );
export const deleteMessage = (
  actor: string,
  id: string,
  messageId: string,
  scope: 'self' | 'everyone',
) =>
  baseApi<Message | null>(
    `${root}/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE', headers: { ...headers(actor), 'X-CSRF-Protection': '1' }, body: { scope } },
  );
