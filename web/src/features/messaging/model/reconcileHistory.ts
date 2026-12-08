import type { QueryClient, QueryKey } from '@tanstack/react-query';

export async function reconcileHistory(
  client: QueryClient,
  key: QueryKey,
  isCurrent: () => boolean,
) {
  if (!isCurrent()) return;
  const reading = client.isFetching({ queryKey: key, exact: true }) > 0;
  // Preserve a newer mount's initial GET, then obtain a snapshot started after the send result.
  await client.invalidateQueries({ queryKey: key, exact: true }, { cancelRefetch: false });
  if (reading && isCurrent())
    await client.refetchQueries(
      { queryKey: key, exact: true, type: 'active' },
      { cancelRefetch: false },
    );
  // Never inject the HTTP send snapshot: a later edit/delete/hide may already supersede it.
}
