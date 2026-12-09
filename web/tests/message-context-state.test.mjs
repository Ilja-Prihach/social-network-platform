import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import { visibleContextData } from '../src/features/messaging/model/contextState.ts';

test('cross-tab access loss hides a cached context while transient failures preserve it', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = { items: [{ id: 'hidden-anchor', text: 'Private quote' }] };
  let status;
  const query = new InfiniteQueryObserver(client, {
    queryKey: ['messaging', 'actor', 'context', 'conversation', 'hidden-anchor'],
    queryFn: async () => {
      if (status) throw { status };
      return page;
    },
    initialPageParam: undefined,
    getNextPageParam: () => undefined,
  });
  const stop = query.subscribe(() => {});
  try {
    await query.refetch();
    for (const code of [500, 404, 403, 401]) {
      status = code;
      await client.invalidateQueries({ queryKey: ['messaging', 'actor'] });
      const result = query.getCurrentResult();
      assert.equal(result.error.status, code);
      assert.equal(result.data.pages[0], page, 'React Query keeps its prior successful data');
      const visible = visibleContextData(result.data, result.error.status);
      assert.equal(visible, code === 500 ? result.data : undefined);
    }
  } finally {
    stop();
    client.clear();
  }
});
