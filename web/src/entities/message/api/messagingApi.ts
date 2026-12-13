import type { MessageContextPage, MessageReactorsPage, MessageReactions, SearchHit, LinkPreview } from '../model/types';
import { baseApi } from '@/shared/api/baseApi';
import { readPreviewImage } from '../model/previewImageResponse';
import type { Conversation, Message, MessagePage } from '../model/types';

const root = '/api/v1/messaging';
export const getMessageLinkPreview = (actor: string, conversation: string, message: string, signal?: AbortSignal) =>
  baseApi<LinkPreview | null>(`${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(message)}/link-preview`, {headers:headers(actor),signal});
export async function getMessageLinkImage(actor: string, path: string, signal: AbortSignal): Promise<Blob> {
  if (!/^\/api\/v1\/messaging\/conversations\/[0-9a-f-]+\/messages\/[0-9a-f-]+\/link-preview\/image\?version=\d+$/.test(path)) throw new Error('Invalid preview image path');
  const response = await fetch(path,{headers:headers(actor),signal,cache:'no-store'});
  return readPreviewImage(response);
}
export const searchMessages = (actor: string, q: string, conversationId?: string, cursor?: string | null, signal?: AbortSignal) => {
  const query = new URLSearchParams({ q });
  if (conversationId) query.set('conversationId', conversationId);
  if (cursor) query.set('cursor', cursor);
  return baseApi<MessagePage<SearchHit>>(`${root}/search?${query}`, { headers: headers(actor), signal });
};
const headers = (actor: string) => ({ 'X-Expected-Viewer': actor });
const page = (cursor: string | null) => (cursor ? `?cursor=${encodeURIComponent(cursor)}` : '');

export const getConversations = (
  actor: string,
  cursor: string | null,
  signal?: AbortSignal,
  folder: 'main' | 'hidden' = 'main',
) => {
  const query = new URLSearchParams();
  if (cursor) query.set('cursor', cursor);
  if (folder === 'hidden') query.set('folder', 'hidden');
  return baseApi<MessagePage<Conversation>>(
    `${root}/conversations${query.size ? '?' + query.toString() : ''}`,
    { headers: headers(actor), signal },
  );
};
export const updateConversationPreferences = (
  actor: string,
  id: string,
  body: ConversationPreferenceUpdate,
) =>
  baseApi<Conversation>(`${root}/conversations/${encodeURIComponent(id)}/preferences`, {
    method: 'PATCH',
    headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
    body,
  });
export type ConversationPreferenceUpdate = {
  hidden?: boolean;
  mute?: null | 'forever' | { seconds: 3600 | 86400 } | { until: string };
  pinned?: boolean;
};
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
export const sendMessage = (
  actor: string,
  id: string,
  attempt: { id: string; text: string; replyToId?: string; attachmentIds?: string[] },
) =>
  baseApi<Message>(`${root}/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
    body: {
      clientMessageId: attempt.id,
      attachmentIds: attempt.attachmentIds ?? [],
      text: attempt.text,
      ...(attempt.replyToId ? { replyToId: attempt.replyToId } : {}),
    },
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

export const getMessageContext = (
  actor: string,
  conversation: string,
  anchor: string,
  input?: { direction: 'older' | 'newer'; cursor: string },
  signal?: AbortSignal,
) =>
  baseApi<MessageContextPage>(
    `${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(anchor)}/context${input ? `?direction=${input.direction}&cursor=${encodeURIComponent(input.cursor)}` : ''}`,
    { headers: headers(actor), signal },
  );
export const forwardMessage = (
  actor: string,
  conversation: string,
  input: { messageId: string; clientMessageId: string },
) =>
  baseApi<Message>(`${root}/conversations/${encodeURIComponent(conversation)}/forward`, {
    method: 'POST',
    headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
    body: input,
  });
export const setMessageReaction = (
  actor: string,
  conversation: string,
  message: string,
  emoji?: string,
) =>
  baseApi<MessageReactions & { messageId: string }>(
    `${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(message)}/reaction`,
    {
      method: emoji === undefined ? 'DELETE' : 'PUT',
      headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
      ...(emoji === undefined ? {} : { body: { emoji } }),
    },
  );
export const getMessageReactors = (
  actor: string,
  conversation: string,
  message: string,
  emoji?: string,
  cursor?: string,
  signal?: AbortSignal,
) => {
  const query = new URLSearchParams();
  if (emoji !== undefined) query.set('emoji', emoji);
  if (cursor) query.set('cursor', cursor);
  return baseApi<MessageReactorsPage>(
    `${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(message)}/reactions${query.size ? '?' + query.toString() : ''}`,
    { headers: headers(actor), signal },
  );
};

export const getPinnedMessages = (
  actor: string,
  conversation: string,
  cursor: string | null,
  signal?: AbortSignal,
) =>
  baseApi<MessagePage<Message>>(
    `${root}/conversations/${encodeURIComponent(conversation)}/pins${page(cursor)}`,
    { headers: headers(actor), signal },
  );
export const setMessagePin = (
  actor: string,
  conversation: string,
  message: string,
  pinned: boolean,
) =>
  baseApi<{ messageId: string; isPinned: boolean }>(
    `${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(message)}/pin`,
    {
      method: pinned ? 'PUT' : 'DELETE',
      headers: { ...headers(actor), 'X-CSRF-Protection': '1' },
      body: {},
    },
  );
