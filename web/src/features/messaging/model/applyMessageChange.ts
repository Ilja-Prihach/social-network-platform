import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { MessageAttachment, MessageQuote } from '@/entities/message';
type Item = {
  id: string;
  version: number;
  attachments?: MessageAttachment[];
  text: string | null;
  deletedAt: string | null;
  readAt: string | null;
  deliveredAt: string | null;
  replyTo?: MessageQuote | null;
};
type Preview = {
  lastMessage: { id: string; text: string | null; deletedAt: string | null } | null;
};
type MessageCache<T> = { pages?: { items: T[] }[]; items?: T[] };
export const messageCacheScope = (key: QueryKey, actor: QueryKey, conversation: unknown) =>
  key[0] === actor[0] &&
  key[1] === actor[1] &&
  ['history', 'context', 'reply-preview', 'pins'].includes(String(key[2])) &&
  key[3] === conversation;
export function mapMessageCache<T>(
  cached: MessageCache<T> | undefined,
  transform: (items: T[]) => T[],
): MessageCache<T> | undefined {
  if (!cached) return cached;
  if (cached.pages)
    return {
      ...cached,
      pages: cached.pages.map((page) => ({ ...page, items: transform(page.items) })),
    };
  return cached.items ? { ...cached, items: transform(cached.items) } : cached;
}
export async function applyMessageChange<T extends Item>(
  client: QueryClient,
  key: QueryKey,
  id: string,
  message: T | null,
  current: () => boolean,
) {
  if (!current()) return;
  const actor = key.slice(0, 2),
    conversation = key[3];
  await client.cancelQueries({ queryKey: actor });
  if (!current()) return;
  const filter = {
    predicate: (query: { queryKey: QueryKey }) =>
      messageCacheScope(query.queryKey, actor, conversation),
  };
  let canonical = message;
  for (const [, cached] of client.getQueriesData<MessageCache<T>>(filter))
    for (const item of cached?.pages?.flatMap((page) => page.items) ?? cached?.items ?? [])
      if (canonical && item.id === id && item.version > canonical.version) canonical = item;
  const replacement = canonical;
  client.setQueriesData<MessageCache<T>>(filter, (cached) =>
    mapMessageCache(cached, (items) =>
      items.flatMap((item) => {
        if (item.id === id)
          return replacement
            ? [
                {
                  ...replacement,
                  readAt: replacement.readAt ?? item.readAt,
                  deliveredAt: replacement.deliveredAt ?? item.deliveredAt,
                },
              ]
            : [];
        if (item.replyTo?.id !== id) return [item];
        const state = !replacement
          ? 'unavailable'
          : replacement.deletedAt
            ? 'deleted'
            : 'available';
        return [
          {
            ...item,
            replyTo: {
              ...item.replyTo,
              state,
              text: state === 'available' ? ((replacement!.text?.trim() ? replacement!.text : replacement!.attachments?.[0]?.filename)?.slice(0, 160) ?? null) : null,
              attachmentKind: state === 'available' && !replacement!.text?.trim() ? replacement!.attachments?.[0]?.kind ?? null : null,
              author: state === 'available' ? item.replyTo.author : null,
            },
          },
        ];
      }),
    ),
  );
  const update = (value: Preview) =>
    value.lastMessage?.id === id
      ? {
          ...value,
          lastMessage: replacement
            ? { ...value.lastMessage, text: replacement.deletedAt ? null : replacement.text?.trim() ? replacement.text : replacement.attachments?.[0]?.filename ?? '', attachmentKind: replacement.deletedAt || replacement.text?.trim() ? null : replacement.attachments?.[0]?.kind ?? null, deletedAt: replacement.deletedAt }
            : null,
        }
      : value;
  client.setQueriesData<InfiniteData<{ items: Preview[] }>>(
    { queryKey: [...actor, 'list'] },
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({ ...page, items: page.items.map(update) })),
      },
  );
  client.setQueriesData<{ value: Preview; token: string }>(
    { queryKey: [...actor, 'detail'] },
    (cached) => cached && { ...cached, value: update(cached.value) },
  );
}

export async function applyMessageReaction(
  client: QueryClient,
  key: QueryKey,
  result: {
    messageId: string;
    reactions: { emoji: string; count: number }[];
    myReaction: string | null;
  },
  current: () => boolean,
) {
  if (!current()) return;
  const actor = key.slice(0, 2),
    conversation = key[3];
  await client.cancelQueries({ queryKey: actor });
  if (!current()) return;
  type ReactionItem = {
    id: string;
    deletedAt: string | null;
    reactions: { emoji: string; count: number }[];
    myReaction: string | null;
  };
  client.setQueriesData<MessageCache<ReactionItem>>(
    { predicate: (query) => messageCacheScope(query.queryKey, actor, conversation) },
    (cached) =>
      mapMessageCache(cached, (items) =>
        items.map((item) =>
          item.id === result.messageId && !item.deletedAt
            ? { ...item, reactions: result.reactions, myReaction: result.myReaction }
            : item,
        ),
      ),
  );
}
