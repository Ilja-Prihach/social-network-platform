import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';

type Item = {
  id: string;
  version: number;
  text: string | null;
  deletedAt: string | null;
  readAt: string | null;
  deliveredAt: string | null;
};
type Preview = {
  lastMessage: { id: string; text: string | null; deletedAt: string | null } | null;
};

// Cancel older actor reads, then clear/replace every loaded representation before a refetch.
export async function applyMessageChange<T extends Item>(
  client: QueryClient,
  key: QueryKey,
  id: string,
  message: T | null,
  current: () => boolean,
) {
  if (!current()) return;
  const actor = key.slice(0, 2);
  await client.cancelQueries({ queryKey: actor });
  if (!current()) return;
  const known = client
    .getQueryData<InfiniteData<{ items: T[] }>>(key)
    ?.pages.flatMap((page) => page.items)
    .filter((item) => item.id === id);
  let canonical = message;
  for (const item of known ?? [])
    if (canonical && item.version > canonical.version) canonical = item;
  const replacement = canonical;
  client.setQueryData<InfiniteData<{ items: T[] }>>(
    key,
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          items: page.items.flatMap((item) => {
            if (item.id !== id) return [item];
            if (!replacement) return [];
            return [
              {
                ...replacement,
                readAt: replacement.readAt ?? item.readAt,
                deliveredAt: replacement.deliveredAt ?? item.deliveredAt,
              },
            ];
          }),
        })),
      },
  );
  const update = (value: Preview) =>
    value.lastMessage?.id === id
      ? {
          ...value,
          lastMessage: replacement
            ? { ...value.lastMessage, text: replacement.text, deletedAt: replacement.deletedAt }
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
