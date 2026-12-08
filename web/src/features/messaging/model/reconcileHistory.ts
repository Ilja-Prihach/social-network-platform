import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';

export async function reconcileHistory<T extends { id: string }>(
  client: QueryClient,
  key: QueryKey,
  message: T,
  isCurrent: () => boolean,
) {
  if (!isCurrent()) return;
  // A newer screen may own the pending initial GET. Let it finish before patching its cache.
  await client.invalidateQueries({ queryKey: key, exact: true }, { cancelRefetch: false });
  if (!isCurrent()) return;
  client.setQueryData<InfiniteData<{ items: T[] }>>(
    key,
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page, index) =>
          index === 0 &&
          !cached.pages.some((candidate) => candidate.items.some((item) => item.id === message.id))
            ? { ...page, items: [message, ...page.items.filter((item) => item.id !== message.id)] }
            : page,
        ),
      },
  );
}
