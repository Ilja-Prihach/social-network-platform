'use client';
import { useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import {
  getConversation,
  messagePreviewText,
  getMessages,
  sendMessage,
  type Message,
  type MessagePage,
} from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import {
  beginSend,
  draftAttachments,
  editDraft,
  emptyDraft,
  failSend,
  finishSend,
  mergeMessages,
  selectReply,
  type DraftState,
} from './messageState';
import { isApiError } from '@/shared/api/types';
import { useAttachmentQueue } from './useAttachmentQueue';
import { reconcileHistory } from './reconcileHistory';
import { revokeGroupCache } from './groupCache';

type ValidatedPage = MessagePage<Message> & { token: string };
export function useConversation(actor: string, id: string) {
  const { client, current, request } = useMessagingAccess(actor);
  const [token] = useState(() => crypto.randomUUID());
  const common = {
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  } as const;
  const detail = useQuery({
    ...common,
    queryKey: ['messaging', actor, 'detail', id],
    queryFn: async ({ signal }) => ({
      value: await request(() => getConversation(actor, id, signal)).catch(async error=>{
        if(isApiError(error)&&error.status===404&&current()===actor)await revokeGroupCache(client,actor,id);
        throw error;
      }),
      token,
    }),
  });
  const history = useInfiniteQuery({
    ...common,
    queryKey: ['messaging', actor, 'history', id],
    queryFn: async ({ pageParam, signal }): Promise<ValidatedPage> => ({
      ...(await request(() => getMessages(actor, id, pageParam, signal))),
      token,
    }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const [draft, setDraft] = useState(emptyDraft);
  const state = useRef(draft);
  const uploads = useAttachmentQueue(actor, id);
  const [sendError, setSendError] = useState<unknown>(null);
  const update = (next: DraftState) => {
    state.current = next;
    setDraft(next);
  };
  const change = (text: string) => update(editDraft(state.current, text));
  const submit = async () => {
    if (!state.current.attempt && !uploads.ready) return;
    const before = state.current.attempt
      ? state.current
      : draftAttachments(state.current, uploads.readyIds());
    const next = beginSend(before, crypto.randomUUID());
    if (next === state.current || !next.attempt) return;
    update(next);
    setSendError(null);
    const attempt = next.attempt;
    uploads.lock(attempt.attachmentIds ?? []);
    try {
      await request(() => sendMessage(actor, id, attempt));
      if (current() !== actor) return;
      update(finishSend(state.current, attempt.id));
      uploads.consume(attempt.attachmentIds ?? []);
      await reconcileHistory(
        client,
        ['messaging', actor, 'history', id],
        () => current() === actor,
      );
      if (current() !== actor) return;
      // Re-read the first list page because sending changes its order and cursor boundaries.
      client.setQueryData<InfiniteData<MessagePage<unknown>>>(
        ['messaging', actor, 'list'],
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.slice(0, 1),
            pageParams: cached.pageParams.slice(0, 1),
          },
      );
      void client.invalidateQueries({ queryKey: ['messaging', actor, 'list'] });
      void client.invalidateQueries({ queryKey: ['messaging', actor, 'detail', id], exact: true });
    } catch (error) {
      if (current() !== actor) return;
      const terminal = isApiError(error) && [400, 404, 409].includes(error.status);
      update(failSend(state.current, attempt.id, terminal));
      if (terminal) {
        uploads.unlock();
        if (
          isApiError<{ error?: { code?: string } }>(error) &&
          error.data?.error?.code === 'ATTACHMENT_NOT_FOUND'
        )
          uploads.renew(attempt.attachmentIds ?? []);
      }
      setSendError(error);
    }
  };
  const validated = history.data?.pages.some((page) => page.token === token) ?? false;
  return {
    detail,
    history,
    conversation: !detail.isError&&detail.data?.token === token ? detail.data.value : null,
    messages: validated ? mergeMessages(history.data!.pages.map((page) => page.items)) : [],
    validated,
    draft,
    change,
    reply: (message: Message | null) =>
      update(
        selectReply(
          state.current,
          message && message.text !== null && !message.deletedAt
            ? {
                id: message.id,
                text: messagePreviewText(message),
                authorProfileId: message.authorProfileId,
              }
            : null,
        ),
      ),
    submit,
    sendError,
    uploads,
  };
}
