import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, imports, globals) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, {
    exports,
    require: (id) => {
      if (!(id in imports)) throw new Error(`Unexpected dependency: ${id}`);
      return imports[id];
    },
    JSON,
    ...globals,
  });
  return exports;
}
function api(fetch) {
  const shared = load('src/shared/api/baseApi.ts', {}, { fetch });
  return load(
    'src/entities/statistics/api/statisticsApi.ts',
    { '@/shared/api/baseApi': shared },
    {},
  );
}
const zero = { postsCount: 0, followersCount: 0, likesCount: 0, commentsCount: 0 };

test('statistics reads exact current values with actor header and no owner query or body', async () => {
  for (const data of [
    zero,
    { postsCount: 2, followersCount: 3, likesCount: 3, commentsCount: 3 },
  ]) {
    let request;
    const { getAuthorStatistics } = api(async (url, options) => {
      request = { url, ...options };
      return Response.json(data);
    });
    const signal = new AbortController().signal;
    assert.deepEqual(await getAuthorStatistics('actor-a', signal), data);
    assert.equal(request.url, '/api/v1/statistics');
    assert.equal(request.method, 'GET');
    assert.equal(request.headers['X-Expected-Viewer'], 'actor-a');
    assert.equal(request.body, undefined);
    assert.equal(request.signal, signal);
  }
});
test('malformed totals are errors rather than invented zeros', async () => {
  for (const data of [
    null,
    [],
    { postsCount: 0 },
    { ...zero, likesCount: -1 },
    { ...zero, commentsCount: 1.5 },
    { ...zero, postsCount: '2' },
    { ...zero, followersCount: null },
    { ...zero, likesCount: Number.MAX_SAFE_INTEGER + 1 },
    { ...zero, ownerId: 'private' },
  ]) {
    const { getAuthorStatistics } = api(async () => Response.json(data));
    await assert.rejects(getAuthorStatistics('actor-a'), /Invalid statistics response/);
  }
});
test('HTTP auth, actor mismatch and temporary failures preserve structured errors', async () => {
  for (const [status, code] of [
    [401, 'UNAUTHENTICATED'],
    [409, 'VIEWER_MISMATCH'],
    [503, 'SESSION_UNAVAILABLE'],
  ]) {
    const { getAuthorStatistics } = api(async () => Response.json({ error: { code } }, { status }));
    await assert.rejects(
      getAuthorStatistics('actor-a'),
      (error) => error.status === status && error.data.error.code === code,
    );
  }
});
test('cancellation and network failures propagate without conversion', async () => {
  const network = new Error('test network error');
  const first = api(async () => {
    throw network;
  });
  await assert.rejects(first.getAuthorStatistics('actor-a'), (error) => error === network);
  const controller = new AbortController();
  const second = api(
    (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {
          once: true,
        });
      }),
  );
  const pending = second.getAuthorStatistics('actor-a', controller.signal);
  const reason = new DOMException('test cancellation', 'AbortError');
  controller.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
});
test('missing actor never starts a private network request', async () => {
  let requests = 0;
  const { getAuthorStatistics } = api(async () => {
    requests++;
    return Response.json(zero);
  });
  await assert.rejects(getAuthorStatistics(''), /viewer/i);
  assert.equal(requests, 0);
});
