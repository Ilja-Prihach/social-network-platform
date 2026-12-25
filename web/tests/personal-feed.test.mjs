import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { focusManager, InfiniteQueryObserver, QueryClient } from '@tanstack/react-query';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nativeRequire = createRequire(import.meta.url);

// Transpile the real TS modules; substitute only framework hooks and HTTP boundaries.
function modules(mocks, globals = {}) {
  const cache = new Map();
  function load(path) {
    const file = existsSync(path) ? path : `${path}.ts`;
    if (cache.has(file)) return cache.get(file).exports;
    const loadedModule = { exports: {} };
    cache.set(file, loadedModule);
    const output = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    runInNewContext(
      output,
      {
        module: loadedModule,
        exports: loadedModule.exports,
        URLSearchParams,
        AbortController,
        ...globals,
        require(specifier) {
          if (specifier in mocks) return mocks[specifier];
          if (specifier === 'server-only') return {};
          if (specifier.endsWith('.scss')) return { default: {} };
          if (specifier.startsWith('@/')) return load(resolve(root, 'src', specifier.slice(2)));
          if (specifier.startsWith('.')) return load(resolve(dirname(file), specifier));
          return nativeRequire(specifier);
        },
      },
      { filename: file },
    );
    return loadedModule.exports;
  }
  return (path) => load(resolve(root, 'src', path));
}

const dto = (id) => ({
  id,
  ownerId: 7,
  userName: 'Author',
  description: 'Post',
  location: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  images: [],
  avatarOwner: null,
  likesCount: 0,
  commentsCount: 0,
  isLiked: false,
  isSaved: false,
  isFollowing: true,
  likesAvatars: [],
  likesUserName: null,
});

function harness({
  me = { userId: 'A' },
  request = async () => ({ items: [], nextCursor: null }),
  globals = {},
} = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  if (me !== undefined) client.setQueryData(['me'], me);
  const calls = [];
  const mocks = {
    react: {
      useRef: (current) => ({ current }),
      useEffect() {},
      useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    },
    '@tanstack/react-query': {
      useQueryClient: () => client,
      useInfiniteQuery: (options) => options,
      useIsMutating: () => 0,
      useMutation: (options) => {
        mocks.mutation = options;
        return { mutate() {} };
      },
    },
    'next/navigation': { useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => '/en/feed', useSearchParams: () => new URLSearchParams() },
    '@/widgets/feed-discovery': { FeedDiscoverySidebar: () => null },
    '@/features/feed-discovery': { feedDiscoveryContent: {} },
    '@/shared/ui/Icon': { Icon: () => null },
    'next-intlayer': {
      useLocale: () => ({ locale: 'en' }),
      useDictionary: () => new Proxy({}, { get: (_target, key) => ({ value: key }) }),
    },
    '@/shared/ui/Alert': { showAlert() {} },
    '@/shared/ui/Button': {
      Button: function TestButton({ children }) {
        return React.createElement('button', null, children);
      },
    },
    '@/entities/profile/profile-follow.content': {},
    '@/entities/user/api/me.server': { getMeServerSafe: async () => me },
    '@/shared/api/server/serverApi': {
      serverApi: async (path, options) => {
        calls.push({ path, options });
        return path === '/api/v1/public-user' ? { totalCount: 12 } : request(path, options);
      },
    },
    '@/shared/api/baseApi': {
      baseApi: async (path, options) => {
        calls.push({ path, options });
        return request(path, options);
      },
    },
    '@/entities/profile/api/profileApi.client': { setProfileFollow: async () => {} },
  };
  const load = modules(mocks, globals);
  mocks['@/entities/post'] = {
    ...load('entities/post/api/getPublicPosts.ts'),
    ...load('entities/post/api/getPersonalPosts.ts'),
    ...load('entities/post/api/discovery.ts'),
    ...load('entities/post/api/postComments.ts'),
    ...load('entities/post/model/mapPublicPostToViewer.ts'),
  };
  mocks['@/widgets/post-card'] = load('widgets/post-card/model/mapPublicPostsToPostCardVM.ts');
  return { client, calls, mocks, load };
}

test('SSR selects personal only for signed-in feed; preview and guests stay public', async () => {
  for (const [me, mode, expected, session] of [
    [{ userId: 'A' }, 'feed', '/api/v1/posts/feed/0', true],
    [{ userId: 'A' }, 'preview', '/api/v1/posts/all/0', 'optional'],
    [null, 'feed', '/api/v1/posts/all/0', 'optional'],
  ]) {
    const h = harness({ me });
    const data = await h
      .load('pages/home/model/getHomePageInitialData.ts')
      .getHomePageInitialData(16, mode);
    assert.ok(h.calls[0].path.startsWith(`${expected}?`));
    assert.equal(h.calls[0].options.session, session);
    assert.equal(data.viewerId, me?.userId ?? null);
    assert.equal(data.nextCursorPostId, null);
    h.client.clear();
  }
});

test('SSR auth failure does not fetch public posts or claim a successful empty feed', async () => {
  const h = harness();
  h.mocks['@/entities/user/api/me.server'].getMeServerSafe = async () => {
    throw { status: 503, data: null };
  };
  const data = await h
    .load('pages/home/model/getHomePageInitialData.ts')
    .getHomePageInitialData(16, 'feed');
  assert.equal(data.viewerId, undefined);
  assert.equal(data.postsError, true);
  assert.equal(
    h.calls.some(({ path }) => path.includes('/posts/')),
    false,
  );
  h.client.clear();
});

test('public preview still loads when independent auth lookup fails', async () => {
  const h = harness();
  h.mocks['@/entities/user/api/me.server'].getMeServerSafe = async () => {
    throw { status: 503, data: null };
  };
  await h.load('pages/home/model/getHomePageInitialData.ts').getHomePageInitialData(4, 'preview');
  assert.ok(h.calls.some(({ path }) => path.startsWith('/api/v1/posts/all/0?')));
  h.client.clear();
});

test('personal SSR snapshot is hidden until browser feed validates identity', () => {
  for (const [me, fresh, visible] of [
    [undefined, false, false],
    [{ userId: 'A' }, false, false],
    [{ userId: 'B' }, true, false],
    [{ userId: 'A' }, true, true],
  ]) {
    const h = harness();
    h.mocks.react = React;
    h.mocks['@/features/auth/model/useMe'] = {
      useMe: () => {
        if (fresh) h.client.setQueryData(['me'], me);
        return { data: me, dataUpdatedAt: h.client.getQueryState(['me']).dataUpdatedAt };
      },
    };
    h.mocks['../model/useHomePosts'] = {
      useHomePosts: () => ({
        isViewerValidated: fresh,
        data: fresh
          ? {
              pages: [
                {
                  items: h.mocks['@/widgets/post-card'].mapPublicPostsToPostCardVM([
                    { ...dto(1), description: me?.userId === 'A' ? 'Snapshot-A' : 'Browser-B' },
                  ]),
                },
              ],
            }
          : undefined,
      }),
    };
    h.mocks['./HomePostViewer'] = { HomePostViewer: () => null };
    h.mocks['./HomeQueryBridge'] = { HomeQueryBridge: () => null };
    h.mocks['@/widgets/people-counter'] = { PeopleCounter: () => null };
    h.mocks['@/widgets/post-card'].FeedPostCard = function TestFeedPostCard({ vm }) {
      return React.createElement('p', null, vm.post.text);
    };
    const { HomePage } = h.load('pages/home/ui/HomePage.tsx');
    const posts = h.mocks['@/widgets/post-card'].mapPublicPostsToPostCardVM([
      { ...dto(1), description: 'Snapshot-A' },
    ]);
    const html = renderToStaticMarkup(
      React.createElement(HomePage, { mode: 'feed', initialViewerId: 'A', initialPosts: posts }),
    );
    assert.equal(html.includes('Snapshot-A'), visible);
    h.client.clear();
  }
});

test('client requests exact page size, uses exclusive cursors and respects explicit end', async () => {
  const h = harness({
    request: async (path) => {
      const size = Number(new URLSearchParams(path.split('?')[1]).get('pageSize'));
      const start = path.includes('/0?') ? 1 : 17;
      return {
        items: Array.from({ length: size }, (_, i) => dto(start + i)),
        nextCursor: start === 1 ? 16 : null,
      };
    },
  });
  const options = h.load('pages/home/model/useHomePosts.ts').useHomePosts([], null, {
    viewerId: 'A',
    mode: 'feed',
    enabled: true,
  });
  const observer = new InfiniteQueryObserver(h.client, options);
  const unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch();
    await observer.fetchNextPage();
    const result = observer.getCurrentResult();
    assert.equal(result.isError, false);
    assert.deepEqual(
      result.data.pages.flatMap((p) => p.items.map((item) => item.post.id)),
      Array.from({ length: 28 }, (_, i) => String(i + 1)),
    );
    assert.equal(result.hasNextPage, false);
    assert.ok(h.calls.every(({ path }) => path.startsWith('/api/v1/posts/feed/')));
    assert.equal(new URLSearchParams(h.calls.at(-1).path.split('?')[1]).get('pageSize'), '12');
  } finally {
    unsubscribe();
    h.client.clear();
  }
});

test('late response for A cannot populate feed after switching to B', async () => {
  let release;
  const h = harness({
    request: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const options = h
    .load('pages/home/model/useHomePosts.ts')
    .useHomePosts([], null, { viewerId: 'A', mode: 'feed' });
  const pending = options.queryFn({ pageParam: 0, signal: new AbortController().signal });
  h.client.setQueryData(['me'], { userId: 'B' });
  release({ items: [dto(1)], nextCursor: null });
  await assert.rejects(pending, (error) => error.status === 409);
  h.client.clear();
});

test('browser binds both private and guest requests to expected identity across tabs', async () => {
  for (const [me, expected] of [
    [{ userId: 'A' }, 'A'],
    [null, 'guest'],
  ]) {
    const h = harness({
      me,
      request: async (_path, options) => {
        assert.equal(options?.headers?.['X-Expected-Viewer'], expected);
        throw { status: 409, data: { error: { code: 'VIEWER_CHANGED' } } };
      },
    });
    const options = h.load('pages/home/model/useHomePosts.ts').useHomePosts([], null, {
      viewerId: me?.userId ?? null,
      mode: 'feed',
    });
    await assert.rejects(
      options.queryFn({ pageParam: 0, signal: new AbortController().signal }),
      (error) => error.status === 409,
    );
    assert.equal(h.client.getQueryData(['me']), undefined);
    h.client.clear();
  }
});

test('cached feed plus a failed first request stays hidden; later background failure keeps validated data', async () => {
  let fail = false;
  const h = harness({
    request: async () => {
      if (fail) throw { status: 503, data: null };
      return { items: [dto(1)], nextCursor: null };
    },
  });
  const useHomePosts = h.load('pages/home/model/useHomePosts.ts').useHomePosts;
  const initial = useHomePosts([], null, { viewerId: 'A', mode: 'feed' });
  const cached = await initial.queryFn({ pageParam: 0, signal: new AbortController().signal });
  h.client.setQueryData(['home-posts', 'feed', 'A'], { pages: [cached], pageParams: [0] });
  const currentMount = Symbol('current mount');
  h.mocks.react.useState = () => [currentMount];
  const options = useHomePosts([], null, { viewerId: 'A', mode: 'feed' });
  const observer = new InfiniteQueryObserver(h.client, { ...options, enabled: false });
  h.mocks['@tanstack/react-query'].useInfiniteQuery = (config) => ({
    ...config,
    ...observer.getCurrentResult(),
  });
  try {
    fail = true;
    await observer.refetch();
    assert.equal(observer.getCurrentResult().isError, true);
    assert.equal(observer.getCurrentResult().data.pages[0].items.length, 1);
    assert.equal(useHomePosts([], null, { viewerId: 'A', mode: 'feed' }).isViewerValidated, false);
    fail = false;
    await observer.refetch();
    assert.equal(useHomePosts([], null, { viewerId: 'A', mode: 'feed' }).isViewerValidated, true);
    fail = true;
    await observer.refetch();
    assert.equal(useHomePosts([], null, { viewerId: 'A', mode: 'feed' }).isViewerValidated, true);
  } finally {
    h.client.clear();
  }
});

test('known viewer mismatch removes actor feed even when identity recovery fails', async () => {
  const h = harness({
    request: async () => {
      throw { status: 409, data: null };
    },
  });
  h.client.setQueryData(['home-posts', 'feed', 'A'], {
    pages: [{ items: [{ post: { id: 'secret-A' } }], nextCursorPostId: null }],
    pageParams: [0],
  });
  const options = h
    .load('pages/home/model/useHomePosts.ts')
    .useHomePosts([], null, { viewerId: 'A', mode: 'feed' });
  await assert.rejects(
    options.queryFn({ pageParam: 0, signal: new AbortController().signal }),
    (error) => error.status === 409,
  );
  await assert.rejects(
    h.client.fetchQuery({
      queryKey: ['me'],
      queryFn: async () => {
        throw { status: 503, data: null };
      },
    }),
  );
  assert.equal(h.client.getQueryData(['me']), undefined);
  assert.equal(h.client.getQueryData(['home-posts', 'feed', 'A']).pages.length, 0);
  h.client.clear();
});

test('follow success clears only actor personal chain and preserves open public detail', async () => {
  const h = harness();
  const old = {
    pages: [
      { items: [], nextCursorPostId: 6 },
      { items: [], nextCursorPostId: null },
    ],
    pageParams: [0, 6],
  };
  h.client.setQueryData(['home-posts', 'feed', 'A'], old);
  h.client.setQueryData(['home-posts', 'feed', 'B'], old);
  h.client.setQueryData(['home-post', '22', 'A'], { ownerId: 7, isFollowing: true });
  h.load('entities/profile/model/useFollow.ts').useFollow({
    profileId: 7,
    isFollowing: true,
    viewer: { userId: 'A', profileId: 1 },
  });
  await h.mocks.mutation.onSuccess(undefined, { profileId: 7, actor: 'A', following: false });
  assert.deepEqual(JSON.parse(JSON.stringify(h.client.getQueryData(['home-posts', 'feed', 'A']))), {
    pages: [],
    pageParams: [],
  });
  assert.deepEqual(h.client.getQueryData(['home-posts', 'feed', 'B']), old);
  assert.equal(h.client.getQueryData(['home-post', '22', 'A']).ownerId, 7);
  assert.equal(h.client.getQueryData(['home-post', '22', 'A']).isFollowing, false);
  h.client.clear();
});

test('active personal chain restarts once at zero instead of restoring SSR initialData', async () => {
  const h = harness();
  const cursors = [];
  const observer = new InfiniteQueryObserver(h.client, {
    queryKey: ['home-posts', 'feed', 'A'],
    initialPageParam: 0,
    initialData: {
      pages: [
        { items: [], nextCursorPostId: 6 },
        { items: [], nextCursorPostId: null },
      ],
      pageParams: [0, 6],
    },
    staleTime: Infinity,
    queryFn: async ({ pageParam }) => {
      cursors.push(pageParam);
      return { items: [], nextCursorPostId: null };
    },
    getNextPageParam: (last) => last.nextCursorPostId ?? undefined,
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    h.load('entities/profile/model/useFollow.ts').useFollow({
      profileId: 7,
      isFollowing: true,
      viewer: { userId: 'A', profileId: 1 },
    });
    await h.mocks.mutation.onSuccess(undefined, { profileId: 7, actor: 'A', following: false });
    assert.deepEqual(cursors, [0]);
    assert.deepEqual(observer.getCurrentResult().data.pageParams, [0]);
    assert.equal(observer.getCurrentResult().data.pages.length, 1);
  } finally {
    unsubscribe();
    h.client.clear();
  }
});

test('failed or late follow result preserves current cache', async () => {
  const h = harness();
  const old = { pages: [{ items: [], nextCursorPostId: 6 }], pageParams: [0] };
  h.client.setQueryData(['home-posts', 'feed', 'A'], old);
  h.load('entities/profile/model/useFollow.ts').useFollow({
    profileId: 7,
    isFollowing: true,
    viewer: { userId: 'A', profileId: 1 },
  });
  const variables = { profileId: 7, actor: 'A', following: false };
  h.mocks.mutation.onError({ status: 500, data: null }, variables);
  assert.deepEqual(h.client.getQueryData(['home-posts', 'feed', 'A']), old);
  h.client.setQueryData(['me'], { userId: 'B' });
  await h.mocks.mutation.onSuccess(undefined, variables);
  assert.deepEqual(h.client.getQueryData(['home-posts', 'feed', 'A']), old);
  h.client.clear();
});

test('SSR personal request forwards only session cookies and disables shared HTTP cache', async () => {
  let request;
  const load = modules(
    {
      'next/headers': {
        headers: async () =>
          new Headers({ cookie: 'legacy=discard; session=test-session; other=discard' }),
      },
      '@/shared/api/server/bffFetch': {
        bffFetch() {
          throw new Error('Legacy BFF must not be used');
        },
      },
    },
    {
      process: { env: { API_URL: 'http://backend.test' } },
      fetch: async (url, options) => {
        request = { url, options };
        return new Response('{"items":[],"nextCursor":null}');
      },
    },
  );
  await load('shared/api/server/serverApi.ts').serverApi('/api/v1/posts/feed/0?pageSize=16', {
    session: true,
  });
  assert.equal(request.url, 'http://backend.test/api/v1/posts/feed/0?pageSize=16');
  assert.equal(request.options.headers.Cookie, 'session=test-session');
  assert.equal(request.options.cache, 'no-store');
  assert.equal(request.options.method, 'GET');
});

function renderHome({ query = {}, me = { data: { userId: 'A' } }, props = {}, open = false } = {}) {
  const h = harness();
  const actions = [];
  const effects = [];
  const buttons = [];
  const items = h.mocks['@/widgets/post-card'].mapPublicPostsToPostCardVM([dto(1)]);
  h.mocks.react = {
    ...React,
    useEffect: (effect) => effects.push(effect),
    ...(open ? { useState: () => [true, () => {}] } : {}),
  };
  h.mocks['next-intlayer'].useDictionary = () =>
    new Proxy({}, { get: (_target, key) => ({ value: key }) });
  h.mocks['@/features/auth/model/useMe'] = {
    useMe: () => ({
      refetch: async () => {
        actions.push('identity');
      },
      ...me,
    }),
  };
  h.mocks['../model/useHomePosts'] = {
    useHomePosts: () => ({
      data: { pages: [{ items, nextCursorPostId: null }] },
      isViewerValidated: true,
      isPending: false,
      isFetching: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      refetch: async () => {
        actions.push('refetch');
      },
      fetchNextPage: async () => {
        actions.push('next');
      },
      restart: async () => {
        actions.push('restart');
      },
      ...query,
    }),
  };
  h.mocks['./HomePostViewer'] = { HomePostViewer: () => null };
  h.mocks['./HomeQueryBridge'] = { HomeQueryBridge: () => null };
  h.mocks['@/widgets/people-counter'] = { PeopleCounter: () => null };
  h.mocks['@/widgets/post-card'].FeedPostCard = function TestFeedPostCard({ vm }) {
    return React.createElement('p', null, `Post-${vm.post.id}`);
  };
  h.mocks['@/shared/ui/Button'] = {
    Button: function TestButton({ children, onClick, disabled }) {
      buttons.push({ label: children, onClick, disabled });
      return React.createElement('button', { disabled }, children);
    },
  };
  const { HomePage } = h.load('pages/home/ui/HomePage.tsx');
  const html = renderToStaticMarkup(React.createElement(HomePage, { mode: 'feed', ...props }));
  h.client.clear();
  return { html, buttons, actions, effects };
}

test('home distinguishes pending identity, successful empty feed and exhausted feed', () => {
  const loading = renderHome({
    me: { data: undefined },
    query: { data: undefined, isPending: true },
  });
  assert.ok(loading.html.includes('feedLoading'));
  assert.equal(loading.html.includes('feedEmpty'), false);
  const empty = renderHome({ query: { data: { pages: [{ items: [], nextCursorPostId: null }] } } });
  assert.ok(empty.html.includes('feedEmpty'));
  assert.equal(empty.html.includes('feedEnd'), false);
  const end = renderHome();
  assert.ok(end.html.includes('Post-1'));
  assert.ok(end.html.includes('feedEnd'));
});

test('unknown identity failure retries identity without claiming guest or empty', async () => {
  const view = renderHome({ me: { data: undefined, isError: true }, query: { data: undefined } });
  assert.ok(view.html.includes('feedSessionFailed'));
  assert.equal(view.html.includes('feedEmpty'), false);
  await view.buttons[0].onClick();
  assert.deepEqual(view.actions, ['identity']);
});

test('next-page error retains cards and retries only next page; bad cursor restarts instead', async () => {
  for (const [error, expectedAction, expectedText] of [
    [{ status: 503, data: null }, 'next', 'feedMoreFailed'],
    [{ status: 400, data: { error: { code: 'INVALID_CURSOR' } } }, 'restart', 'feedCursorChanged'],
  ]) {
    const view = renderHome({
      query: { isError: true, isFetchNextPageError: true, hasNextPage: true, error },
    });
    assert.ok(view.html.includes('Post-1'));
    assert.ok(view.html.includes(expectedText));
    assert.equal(view.html.includes('feedEnd'), false);
    await view.buttons[0].onClick();
    assert.deepEqual(view.actions, [expectedAction]);
  }
});

test('closed viewer resumes missing page immediately; open viewer and errors do not auto-loop', () => {
  for (const [open, error, calls] of [
    [false, false, 1],
    [true, false, 0],
    [false, true, 0],
  ]) {
    const view = renderHome({
      open,
      query: { data: undefined, isViewerValidated: false, isError: error },
    });
    view.effects.forEach((effect) => effect());
    assert.equal(view.actions.filter((action) => action === 'refetch').length, calls);
  }
});

test('restart discards old cursors and SSR seed, refetches only first page and preserves other actor', async () => {
  const h = harness();
  const old = {
    pages: [
      { items: [], nextCursorPostId: 7 },
      { items: [], nextCursorPostId: null },
    ],
    pageParams: [0, 7],
  };
  h.client.setQueryData(['home-posts', 'feed', 'A'], old);
  h.client.setQueryData(['home-posts', 'feed', 'B'], old);
  const options = h
    .load('pages/home/model/useHomePosts.ts')
    .useHomePosts([], null, { viewerId: 'A', mode: 'feed', enabled: true });
  const observer = new InfiniteQueryObserver(h.client, {
    ...options,
    refetchOnMount: false,
    staleTime: Infinity,
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await options.restart();
    assert.equal(h.calls.length, 1);
    assert.ok(h.calls[0].path.startsWith('/api/v1/posts/feed/0?'));
    assert.deepEqual(observer.getCurrentResult().data.pageParams, [0]);
    assert.deepEqual(h.client.getQueryData(['home-posts', 'feed', 'B']), old);
  } finally {
    unsubscribe();
    h.client.clear();
  }
});

test('restart ignores an actor switch while cancellation is awaited', async () => {
  const h = harness();
  const old = { pages: [{ items: [], nextCursorPostId: 7 }], pageParams: [0] };
  h.client.setQueryData(['home-posts', 'feed', 'A'], old);
  const options = h.load('pages/home/model/useHomePosts.ts').useHomePosts([], null, {
    viewerId: 'A',
    mode: 'feed',
    enabled: true,
  });
  const pending = options.restart();
  h.client.setQueryData(['me'], { userId: 'B' });
  await pending;
  assert.deepEqual(h.client.getQueryData(['home-posts', 'feed', 'A']), old);
  assert.equal(h.calls.length, 0);
  h.client.clear();
});

test('focus and interval do not erase a next-page error or automatically retry it', async () => {
  let allowNext = false;
  const h = harness({
    request: async (path) => {
      if (!path.includes('/0?')) {
        if (!allowNext) throw { status: 503, data: null };
        return { items: [dto(2)], nextCursor: null };
      }
      return { items: [dto(1)], nextCursor: 1 };
    },
  });
  const options = h.load('pages/home/model/useHomePosts.ts').useHomePosts([], null, {
    viewerId: 'A',
    mode: 'feed',
    enabled: true,
  });
  const observer = new InfiniteQueryObserver(h.client, { ...options, staleTime: 0 });
  const previousFocus = focusManager.isFocused();
  h.client.mount();
  const unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch();
    await observer.fetchNextPage();
    assert.equal(observer.getCurrentResult().isError, true);
    const calls = h.calls.length;
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(h.calls.length, calls);
    assert.equal(observer.getCurrentResult().isError, true);
    const failedQuery = h.client.getQueryCache().find({ queryKey: ['home-posts', 'feed', 'A'] });
    const interval =
      typeof options.refetchInterval === 'function'
        ? options.refetchInterval(failedQuery)
        : options.refetchInterval;
    assert.equal(interval, false);
    assert.equal(observer.shouldFetchOnReconnect(), false);
    allowNext = true;
    await observer.fetchNextPage();
    assert.equal(observer.getCurrentResult().isError, false);
    assert.notEqual(options.refetchInterval(failedQuery), false);
    assert.equal(observer.shouldFetchOnReconnect(), true);
  } finally {
    unsubscribe();
    h.client.unmount();
    h.client.clear();
    focusManager.setFocused(previousFocus);
  }
});

test('SSR data is seeded only for the matching resolved viewer, including a successful empty page', () => {
  const h = harness();
  const useHomePosts = h.load('pages/home/model/useHomePosts.ts').useHomePosts;
  const rejected = useHomePosts([], 99, {
    viewerId: 'B',
    mode: 'feed',
    initialDataAvailable: false,
  });
  assert.equal(rejected.initialData, undefined);
  const accepted = useHomePosts([], null, {
    viewerId: 'A',
    mode: 'feed',
    initialDataAvailable: true,
  });
  assert.equal(accepted.initialData.pages.length, 1);
  assert.equal(accepted.initialData.pages[0].nextCursorPostId, null);
  h.client.clear();
});


test('discovery feed binds tab/tag, actor and opaque cursors to independent page chains', async () => {
  const h = harness({ request: async () => ({ items: [dto(4)], nextCursor: 'opaque-next' }) });
  const hook = h.load('pages/home/model/useHomePosts.ts').useHomePosts;
  const options = hook([], null, { viewerId: 'A', mode: 'feed', discovery: { tab: 'popular', tag: 'שלום' } });
  const signal = new AbortController().signal;
  const page = await options.queryFn({ pageParam: 0, signal });
  const params = new URLSearchParams(h.calls[0].path.split('?')[1]);
  assert.equal(params.get('tab'), 'popular');
  assert.equal(params.get('tag'), 'שלום');
  assert.equal(params.get('limit'), '16');
  assert.equal(h.calls[0].options.headers['X-Expected-Viewer'], 'A');
  assert.equal(h.calls[0].options.signal, signal);
  assert.equal(options.getNextPageParam(page), 'opaque-next');
  await options.queryFn({ pageParam: 'opaque-next', signal });
  assert.equal(new URLSearchParams(h.calls[1].path.split('?')[1]).get('cursor'), 'opaque-next');
  assert.notDeepEqual(options.queryKey, hook([], null, { viewerId: 'A', mode: 'feed', discovery: { tab: 'following', tag: null } }).queryKey);
  h.client.clear();
});

test('discovery readers suppress an answer that arrives after an actor switch', async () => {
  const h = harness();
  const checked = h.load('features/feed-discovery/useDiscoveryRequest.ts').useDiscoveryRequest('A');
  let finish;
  const response = checked(() => new Promise((resolve) => { finish = resolve; }));
  h.client.setQueryData(['me'], { userId: 'B' });
  finish({ items: ['private-A'] });
  await assert.rejects(response, (error) => error.status === 409);
  h.client.clear();
});

test('saved mutations use Expected-Viewer and reject a stale actor before HTTP', async () => {
  const h = harness({ request: async () => ({ isSaved: true }) });
  h.load('features/post/post-actions/model/usePostSaveShare.ts').usePostSaveShare({ id: '4', isSaved: false }, 'A');
  await h.mocks.mutation.mutationFn({ source: { id: '4' }, actor: 'A', saved: true });
  assert.equal(h.calls[0].path, '/api/v1/posts/4/saved');
  assert.equal(h.calls[0].options.method, 'PUT');
  assert.equal(h.calls[0].options.headers['X-CSRF-Protection'], '1');
  assert.equal(h.calls[0].options.headers['X-Expected-Viewer'], 'A');
  h.client.setQueryData(['me'], { userId: 'B' });
  await assert.rejects(h.mocks.mutation.mutationFn({ source: { id: '4' }, actor: 'A', saved: false }), (error) => error.status === 409);
  assert.equal(h.calls.length, 1);
  h.client.clear();
});

test('share copies the localized canonical post link, not filters or comment state', async () => {
  let copied;
  const h = harness({ globals: { URL, DOMException, window: { location: { origin: 'https://example.test' } }, navigator: { clipboard: { writeText: async (url) => { copied = url; } } } } });
  const action = h.load('features/post/post-actions/model/usePostSaveShare.ts').usePostSaveShare({ id: '4' }, null);
  await action.onShare();
  const url = new URL(copied);
  assert.equal(url.origin, 'https://example.test');
  assert.equal(url.searchParams.get('postId'), '4');
  assert.equal([...url.searchParams].length, 1);
  assert.ok(url.pathname.endsWith('/feed'));
  h.client.clear();
});


test('search query keys and requests bind kind, literal text, actor and AbortSignal', async () => {
  const h = harness({ request: async () => ({ items: [], nextCursor: null }) });
  const useResults = h.load('features/feed-discovery/useSearchResults.ts').useSearchResults;
  const signal = new AbortController().signal;
  const options = useResults('100%_', 'posts', 'A', true);
  await options.queryFn({ pageParam: null, signal });
  const params = new URLSearchParams(h.calls[0].path.split('?')[1]);
  assert.equal(params.get('q'), '100%_');
  assert.equal(params.get('kind'), 'posts');
  assert.equal(h.calls[0].options.signal, signal);
  assert.notDeepEqual(options.queryKey, useResults('100%_', 'profiles', 'A', true).queryKey);
  assert.notDeepEqual(options.queryKey, useResults('100%_', 'posts', 'B', true).queryKey);
  assert.equal(useResults('a', 'posts', 'A', true).enabled, false);
  h.client.clear();
});


test('route viewer binds detail read to expected actor and clears stale identity on mismatch', async () => {
  const h = harness({ request: async () => { throw { status: 409, data: { error: { code: 'VIEWER_CHANGED' } } }; } });
  let captured;
  h.mocks['@tanstack/react-query'].useQuery = (options) => { captured = options; return { isPending: true }; };
  h.mocks['next/navigation'].useSearchParams = () => new URLSearchParams('postId=4');
  h.mocks['./PostViewerModal'] = { PostViewerModal: () => null };
  h.load('widgets/post-viewer-modal/ui/PostRouteViewer.tsx').PostRouteViewer({ viewerId: 'A', mode: 'feed', onViewingChange() {} });
  h.client.setQueryData(['home-post', '4', 'A'], { id: '4', isSaved: true });
  await assert.rejects(captured.queryFn({ signal: new AbortController().signal }), (error) => error.status === 409);
  assert.equal(h.calls[0].options.headers?.['X-Expected-Viewer'], 'A');
  assert.equal(h.client.getQueryData(['home-post', '4', 'A']), undefined);
  assert.equal(h.client.getQueryData(['me']), undefined);
  h.client.clear();
});


test('profile post reader binds Expected-Viewer and clears pages on cookie mismatch', async () => {
  const h = harness({ request: async () => { throw { status: 409, data: null }; } });
  h.mocks['@/entities/profile'] = h.load('entities/profile/api/profileApi.client.ts');
  const options = h.load('entities/profile/model/useProfilePostsInfiniteQuery.ts').useProfilePostsInfiniteQuery(7, true, undefined, 'A');
  await assert.rejects(options.queryFn({ pageParam: null, signal: new AbortController().signal }), (error) => error.status === 409);
  assert.equal(h.calls[0].options.headers['X-Expected-Viewer'], 'A');
  assert.equal(h.client.getQueryData(['profile-posts', 7, 'A']).pages.length, 0);
  assert.equal(h.client.getQueryData(['me']), undefined);
  h.client.clear();
});


test('visible user count uses the same-origin Nest read contract', async () => {
  const h = harness({ request: async () => ({ totalCount: 19 }) });
  assert.equal(await h.load('features/people-counter/api/getPeopleCount.ts').getPeopleCount(), 19);
  assert.equal(h.calls[0].path, '/api/v1/public-user');
  h.client.clear();
});

test('viewer shows an explicit total below the actions, even when liker names exist', () => {
  const h = harness();
  h.mocks.react = React;
  h.mocks['next-intlayer'].useDictionary = () => new Proxy({}, { get: (_target, key) => ({ value: { countOne: '{count} like', countFew: '{count} likes', countOther: '{count} likes', named: 'Liked by {name}', namedOne: 'Liked by {name} and {count} other', namedFew: 'Liked by {name} and {count} others', namedOther: 'Liked by {name} and {count} others' }[key] ?? key }) });
  h.mocks['@/entities/post'].PostLikesSummary = h.load('entities/post/ui/PostLikesSummary.tsx').PostLikesSummary;
  const { PostViewerFooter } = h.load('widgets/post-viewer-modal/ui/components/PostViewerFooter.tsx');
  const props = {
    commentDraft: '', onCommentChange() {}, onCommentSubmit() {}, canComment: false,
    commentError: null, isAuthPending: false, isEditMode: false, isActionPending: false,
    likeIconId: 'heart-outline', isLiked: false, isLikePending: false, onLike() {},
    onShare() {}, onSave() {}, isSaved: false, isSavePending: false,
    likesAvatars: [], createdAtLabel: '', onSaveChanges() {}, saveChangesText: 'Save',
    likePostLabel: 'Like', sharePostLabel: 'Share', savePostLabel: 'Save',
    likesUserName: 'Author', addCommentPlaceholder: 'Comment', publishText: 'Publish',
  };
  for (const count of [124, 125, 0]) {
    const html = renderToStaticMarkup(React.createElement(PostViewerFooter, { ...props, likesCount: count }));
    assert.match(html, new RegExp(`<p[^>]*><strong>${count}</strong> likes</p>`));
    assert.ok(html.includes('aria-label="Like"'));
  }
  h.client.clear();
});


test('feed card shows the full total like Instagram, not remaining named likers', () => {
  const h = harness({ me: null });
  h.mocks.react = React;
  h.mocks['next-intlayer'].useDictionary = () => new Proxy({}, { get: (_target, key) => ({ value: { countOne: '{count} like', countFew: '{count} likes', countOther: '{count} likes', named: 'Liked by {name}', namedOne: 'Liked by {name} and {count} other', namedFew: 'Liked by {name} and {count} others', namedOther: 'Liked by {name} and {count} others' }[key] ?? key }) });
  h.mocks['@/entities/post'].PostLikesSummary = h.load('entities/post/ui/PostLikesSummary.tsx').PostLikesSummary;
  h.mocks['@/entities/user'] = { UserBadge: () => null };
  h.mocks['@/entities/post/ui/PostMediaCarousel'] = { PostMediaCarousel: () => null };
  h.mocks['@/features/post/toggle-text'] = { PostText: () => null };
  h.mocks['@/features/auth/model/useMe'] = { useMe: () => ({ data: null, isPending: false }) };
  h.mocks['@/features/post/post-comments'] = { usePostComments: () => ({ count: 0, draft: '', canSubmit: false, error: null, submit() {}, onChange() {} }) };
  h.mocks['@/features/post/post-actions'] = {
    ...h.load('features/post/post-actions/model/usePostLike.ts'),
    ...h.load('features/post/post-actions/model/usePostSaveShare.ts'),
    usePostViewerActions: () => ({ menuItems: [], isActionPending: false, isEditMode: false, descriptionDraft: '', descriptionForView: '', setDescriptionDraft() {}, handleSaveChanges() {}, handleRequestExitEditMode() {} }),
  };
  const { FeedPostCard } = h.load('widgets/post-card/ui/FeedPostCard.tsx');
  for (const count of [124, 125, 0]) {
    const vm = h.mocks['@/widgets/post-card'].mapPublicPostsToPostCardVM([{ ...dto(4), likesCount: count, likesUserName: 'FirstLiker' }])[0];
    const html = renderToStaticMarkup(React.createElement(FeedPostCard, { vm }));
    assert.match(html, new RegExp(`<p[^>]*><strong>${count}</strong> likes</p>`));
  }
  h.client.clear();
});


test('feed toolbar reveals on the first upward pixel and ignores small downward jitter', () => {
  const h = harness();
  const next = h.load('pages/home/model/useFeedToolbar.ts').nextToolbarState;
  let state = next({ y: 0, downFrom: 0, visible: true }, 40);
  assert.equal(state.visible, false);
  state = next(state, 900);
  assert.equal(state.visible, false);
  state = next(state, 899);
  assert.equal(state.visible, true);
  state = next(state, 904);
  assert.equal(state.visible, true);
  state = next(state, 912);
  assert.equal(state.visible, false);
  h.client.clear();
});

test('feed toolbar remains available at the top and while its search has focus', () => {
  const h = harness();
  const next = h.load('pages/home/model/useFeedToolbar.ts').nextToolbarState;
  let state = next({ y: 900, downFrom: 100, visible: false }, 1100, true);
  assert.equal(state.visible, true);
  assert.equal(state.downFrom, 1100);
  state = next(state, 1101);
  assert.equal(state.visible, true);
  state = next(state, -5);
  assert.equal(state.visible, true);
  assert.equal(state.y, 0);
  h.client.clear();
});
