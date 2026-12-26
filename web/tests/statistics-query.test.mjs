import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import ts from 'typescript';

const totals = { postsCount: 0, followersCount: 0, likesCount: 0, commentsCount: 0 };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function harness(request) {
  const client = new QueryClient();
  client.setQueryData(['me'], { userId: 'A' });
  const effects = [];
  let observer;
  const loadedModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL('../src/pages/statistics/model/useAuthorStatistics.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(source, {
    module: loadedModule, exports: loadedModule.exports,
    require(id) {
      if (id === 'react') return { useEffect: (effect) => effects.push(effect) };
      if (id === '@tanstack/react-query') return {
        useQueryClient: () => client,
        useQuery: (options) => { observer = new QueryObserver(client, options); return observer; },
      };
      if (id === '@/entities/statistics') return { getAuthorStatistics: request };
      if (id === '@/shared/api/types') return { isApiError: (e) => e && typeof e.status === 'number' && 'data' in e };
      throw new Error(id);
    },
  });
  const mount = (viewer) => {
    loadedModule.exports.useAuthorStatistics(viewer);
    const current = observer;
    const unsubscribe = current.subscribe(() => {});
    const cleanup = effects.pop()();
    return { observer: current, stop: () => { unsubscribe(); cleanup(); } };
  };
  return { client, mount };
}

test('zero is success, refresh updates data and failure stays an error until retry', async () => {
  let response = totals;
  const error = { status: 503, data: null };
  const h = harness(async () => { if (!response) throw error; return response; });
  const view = h.mount('A');
  try {
    await tick();
    assert.deepEqual(view.observer.getCurrentResult().data, totals);
    response = { ...totals, postsCount: 4 };
    await view.observer.refetch();
    assert.equal(view.observer.getCurrentResult().data.postsCount, 4);
    response = null;
    await view.observer.refetch();
    assert.equal(view.observer.getCurrentResult().error, error);
    assert.equal(h.client.getQueryData(['me']).userId, 'A');
    response = totals;
    await view.observer.refetch();
    assert.equal(view.observer.getCurrentResult().isSuccess, true);
  } finally { view.stop(); h.client.clear(); }
});

test('account switch/logout cancels A, removes its cache and ignores an uncancellable late response', async () => {
  for (const next of [{ userId: 'B' }, null]) {
    let finish;
    let signal;
    const h = harness((viewer, abort) => {
      if (viewer === 'B') return Promise.resolve({ ...totals, postsCount: 2 });
      signal = abort;
      return new Promise((resolve) => { finish = resolve; });
    });
    const a = h.mount('A');
    h.client.setQueryData(['me'], next);
    a.stop();
    assert.equal(signal.aborted, true);
    assert.equal(h.client.getQueryCache().find({ queryKey: ['author-statistics', 'A'], exact: true }), undefined);
    const b = next ? h.mount('B') : null;
    finish({ ...totals, postsCount: 99 });
    await tick();
    assert.equal(h.client.getQueryData(['author-statistics', 'A']), undefined);
    if (b) { assert.equal(b.observer.getCurrentResult().data.postsCount, 2); b.stop(); }
    h.client.clear();
  }
});

test('401/409 revalidate the current identity; a stale actor makes no request', async () => {
  for (const status of [401, 409]) {
    const h = harness(async () => { throw { status, data: null }; });
    const view = h.mount('A');
    await tick();
    assert.equal(h.client.getQueryState(['me']).isInvalidated, true);
    assert.equal(view.observer.getCurrentResult().error.status, status);
    view.stop(); h.client.clear();
  }
  let calls = 0;
  const h = harness(async () => { calls++; return totals; });
  h.client.setQueryData(['me'], { userId: 'B' });
  const stale = h.mount('A');
  await tick();
  assert.equal(calls, 0);
  stale.stop(); h.client.clear();
});
