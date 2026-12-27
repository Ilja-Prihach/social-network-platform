import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
function load(path, mocks, globals = {}) {
  const loadedModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(source, { module: loadedModule, exports: loadedModule.exports,
    require: (id) => id in mocks ? mocks[id] : require(id), URLSearchParams, ...globals });
  return loadedModule.exports;
}
function harness() {
  const slots = []; let index = 0; let effects = []; let hook;
  let siblingRender = false; let renderStateWrites = 0; let stateWrites = 0;
  const changed = (a, b) => !a || a.some((value, i) => value !== b[i]);
  function useTestState(initial) {
    const position = index++;
    if (!(position in slots)) slots[position] = typeof initial === 'function' ? initial() : initial;
    return [slots[position], (next) => { stateWrites++; if (siblingRender) renderStateWrites++; slots[position] = typeof next === 'function' ? next(slots[position]) : next; }];
  }
  function useTestRef(initial) {
    const [value] = useTestState(() => ({ current: initial })); return value;
  }
  function useTestCallback(callback, deps) {
    const position = index++;
    if (changed(slots[position]?.deps, deps)) slots[position] = { callback, deps };
    return slots[position].callback;
  }
  function useTestEffect(effect, deps) {
    const position = index++;
    if (changed(slots[position]?.deps, deps)) {
      slots[position]?.cleanup?.();
      slots[position] = { deps }; effects.push(() => { slots[position].cleanup = effect(); });
    }
  }
  return {
    react: { useState: useTestState, useRef: useTestRef, useCallback: useTestCallback, useEffect: useTestEffect },
    bind(next) { hook = next; },
    whileSiblingRenders(action) { siblingRender = true; try { action(); } finally { siblingRender = false; } },
    renderStateWrites: () => renderStateWrites,
    stateWrites: () => stateWrites,
    render() { index = 0; const result = hook(); const queued = effects; effects = []; queued.forEach((effect) => effect()); return result; },
    async settle() { await new Promise(setImmediate); return this.render(); },
    unmount() { slots.forEach((slot) => slot?.cleanup?.()); },
  };
}
const me = (userId = 'A', required = true) => ({ userId, profileId: 7, userName: 'internal', email: 'a@example.test', isBlocked: false, usernameSetupRequired: required });
function fixture(api = {}) {
  const h = harness(); const client = new QueryClient(); const calls = [];
  if (!api.initialUnknown) client.setQueryData(['me'], me());
  const router = { replace: (url) => calls.push(['route', url]) };
  const { useUsernameSetup } = load('src/features/auth/username-setup/model/useUsernameSetup.ts', {
    react: h.react, '@tanstack/react-query': { useQueryClient: () => client },
    'next/navigation': { useRouter: () => router }, 'next-intlayer': { useLocale: () => ({ locale: 'ru' }) },
    '@/entities/user/api/usernameSetup': { saveUsername: async (...args) => { calls.push(['put', ...args]); return api.put?.(); } },
    '@/entities/user/api/me': { getMe: async () => { calls.push(['me']); return api.get ? api.get() : me('A', false); } },
  });
  h.bind(() => useUsernameSetup(me())); h.render(); return { h, client, calls };
}
test('adapter sends only username with CSRF and expected actor', async () => {
  let request;
  const { saveUsername } = load('src/entities/user/api/usernameSetup.ts', { '@/shared/api/baseApi': { baseApi: async (...args) => { request = args; } } });
  await saveUsername(' Alice_7 ', 'A');
  assert.equal(request[0], '/api/v1/users/profile/username');
  assert.equal(JSON.stringify(request[1]), JSON.stringify({ method: 'PUT', headers: { 'X-CSRF-Protection': '1', 'X-Expected-Viewer': 'A' }, body: { userName: 'Alice_7' } }));
});
test('save waits for real me, blocks duplicates; verification retry does not repeat PUT', async () => {
  let attempt = 0;
  const f = fixture({ get: async () => { if (!attempt++) throw new Error('offline'); return me('A', false); } });
  let view = f.h.render(); view.setUserName('Alice_7'); view = f.h.render(); view.submit(); view.submit();
  view = await f.h.settle(); assert.equal(view.retryMe, true); assert.equal(f.client.getQueryData(['me']).usernameSetupRequired, true);
  view.retry(); await f.h.settle();
  assert.deepEqual(f.calls, [['put', 'Alice_7', 'A'], ['me'], ['me'], ['route', '/ru/profile/7']]);
  assert.equal(f.client.getQueryData(['me']).usernameSetupRequired, false); f.h.unmount();
});
test('invalid/occupied responses keep input and expose field errors; initial unknown cannot mutate', async () => {
  for (const [status, code, expected] of [[400, 'VALIDATION_ERROR', 'invalid'], [409, 'USERNAME_UNAVAILABLE', 'occupied']]) {
    const f = fixture({ put: async () => { throw { status, data: { error: { code, fields: { userName: 'rejected' } } } }; } });
    let view = f.h.render(); view.setUserName('Alice_7'); view = f.h.render(); view.submit(); view = await f.h.settle();
    assert.equal(view.error, expected); assert.equal(view.userName, 'Alice_7'); f.h.unmount();
  }
  const f = fixture(); f.client.removeQueries({ queryKey: ['me'] }); let view = f.h.render();
  view.setUserName('Alice'); view = f.h.render(); view.submit(); await f.h.settle(); assert.deepEqual(f.calls, []); f.h.unmount();
});
test('late success after unmount or A→B→A cannot update cache or navigate', async () => {
  for (const unmount of [false, true]) {
    let done; const wait = new Promise((resolve) => { done = resolve; }); const f = fixture({ get: () => wait });
    let view = f.h.render(); view.setUserName('Alice'); view = f.h.render(); view.submit(); await f.h.settle();
    if (unmount) f.h.unmount(); else { f.client.setQueryData(['me'], me('B')); f.client.setQueryData(['me'], me()); }
    done(me('A', false)); await f.h.settle(); assert.equal(f.client.getQueryData(['me']).usernameSetupRequired, true);
    assert.ok(!f.calls.some((call) => call[0] === 'route')); f.h.unmount();
  }
});
test('SSR unknown cache retries initial confirmation then allows first username save', async () => {
  let count = 0;
  const f = fixture({ initialUnknown: true, get: async () => {
    count++;
    if (count === 1) throw new Error('offline');
    return me('A', count === 2);
  } });
  let view = f.h.render(); assert.equal(view.ready, false);
  view.retry(); view = await f.h.settle(); view.retry(); view = await f.h.settle();
  assert.equal(view.ready, true); assert.equal(view.retryMe, false);
  view.setUserName('Alice'); view = f.h.render(); view.submit(); await f.h.settle();
  assert.equal(f.calls.filter((call) => call[0] === 'put').length, 1); f.h.unmount();
});

test('setup renders an empty username field and all six translated save controls', () => {
  const { default: dictionary } = load('src/features/auth/username-setup/username-setup.content.ts', { intlayer: { t: (values) => values } });
  for (const locale of ['en', 'ru', 'fr', 'es', 'it', 'he']) {
    const { UsernameSetup } = load('src/features/auth/username-setup/ui/UsernameSetup.tsx', {
      'next-intlayer': { useDictionary: () => Object.fromEntries(Object.entries(dictionary.content).map(([key, value]) => [key, { value: value[locale] }])) },
      '../username-setup.content': { default: dictionary }, './UsernameSetup.module.scss': { default: {} },
      '../model/useUsernameSetup': { useUsernameSetup: () => ({ userName: '', ready: true, busy: false, retryMe: false, setUserName() {}, submit() {} }) },
      '@/features/auth/sign-out/model/useSignOut': { useSignOut: () => ({ signOut() {}, isLoading: false }) },
      '@/shared/ui/Input': { Input: ({ label, value }) => React.createElement('label', null, label, React.createElement('input', { value, readOnly: true })) },
      '@/shared/ui/Button': { Button: ({ children, variant: _variant, ...props }) => React.createElement('button', props, children) },
    });
    const html = renderToStaticMarkup(React.createElement(UsernameSetup, { viewer: me() }));
    assert.ok(html.includes('value=""')); assert.ok(!html.includes('internal')); assert.ok(html.includes(dictionary.content.save[locale]));
  }
});
test('AppShell resumes SSR setup, hides normal content and sidebar; established users retain both', () => {
  for (const [cached, initial, required, ordinary] of [[undefined, me(), true, false], [me(), undefined, true, false], [me('A', false), undefined, false, true], [undefined, undefined, false, false]]) {
    const pass = ({ children }) => children;
    const empty = () => null;
    const { AppShell } = load('src/app/providers/AppShell.tsx', {
      '@layout-ui/app-frame': { AppFrame: ({ header, sidebar, children }) => React.createElement('div', null, header, sidebar, children) },
      '@/app/providers/ReactQueryProvider': { ReactQueryProvider: pass },
      '@/shared/ui/Alert/Alert': { Alert: empty }, '@/shared/ui/SvgSprite': { SvgSprite: empty }, '@/shared/ui/ModalWindow': { ModalWindow: empty },
      '@/widgets/header/ui/Header': { Header: () => React.createElement('header', null, 'header') },
      '@/widgets/sidebar/ui/Sidebar': { Sidebar: () => React.createElement('aside', null, 'sidebar') },
      '@/features/auth/model/useMe': { useMe: () => ({ data: cached, isPending: cached === undefined }) },
      '@/features/auth/model/useSessionActivity': { useSessionActivity() {} }, '@/features/push-notifications': { usePushSessionSync() {} },
      '@/features/messaging': { MessagingRealtimeProvider: pass }, './AppShell.module.scss': { default: {} },
      '@/features/auth/username-setup': { UsernameSetup: () => React.createElement('section', null, 'username form') },
    });
    const html = renderToStaticMarkup(React.createElement(AppShell, { initialMe: initial }, 'ordinary content'));
    assert.equal(html.includes('username form'), required); assert.equal(html.includes('ordinary content'), ordinary);
    assert.equal(html.includes('<aside>'), ordinary); assert.ok(html.includes('<header>'));
  }
});


test('setup holds the old callback hidden through background me completion and delayed profile navigation', async () => {
  let finishSave;
  const saved = new Promise((done) => { finishSave = done; });
  const setup = fixture({ put: () => saved });
  const shell = harness();
  const callback = harness();
  let pathname = '/ru/oauth/google';
  let children;
  let callbackMounts = 0;
  const callbackRoutes = [];
  const callbackRouter = { replace: (target) => callbackRoutes.push(target) };
  const oauth = load('src/entities/auth/api/googleOAuthApi.ts', { '@/shared/api/baseApi': {} });
  const { useGoogleCallback } = load('src/features/auth/oauth/model/useGoogleCallback.ts', {
    react: callback.react, '@tanstack/react-query': { useQueryClient: () => setup.client },
    'next/navigation': { useRouter: () => callbackRouter, useSearchParams: () => new URLSearchParams('result=success') },
    'next-intlayer': { useLocale: () => ({ locale: 'ru' }) },
    '@/entities/auth/api/googleOAuthApi': oauth,
    '@/entities/user/api/me': { getMe: async () => me('A', false) },
    '@/features/auth/model/store': { useAuthStore: (select) => select({ setAuth() {} }) },
    '@/shared/api/types': { isApiError: () => false },
    './useOauthLogin': { useOauthLogin: () => ({ startGoogleLogin() {}, googlePending: false }) },
  });
  callback.bind(useGoogleCallback);
  function CallbackPage() {
    callbackMounts++;
    callback.render();
    return 'old callback';
  }
  const pass = ({ children }) => children;
  const empty = () => null;
  const { AppShell } = load('src/app/providers/AppShell.tsx', {
    react: shell.react, 'next/navigation': { usePathname: () => pathname },
    '@layout-ui/app-frame': { AppFrame: pass }, '@/app/providers/ReactQueryProvider': { ReactQueryProvider: pass },
    '@/shared/ui/Alert/Alert': { Alert: empty }, '@/shared/ui/SvgSprite': { SvgSprite: empty },
    '@/shared/ui/ModalWindow': { ModalWindow: empty }, '@/widgets/header/ui/Header': { Header: empty },
    '@/widgets/sidebar/ui/Sidebar': { Sidebar: empty },
    '@/features/auth/model/useMe': { useMe: () => ({ data: setup.client.getQueryData(['me']), isPending: false }) },
    '@/features/auth/model/useSessionActivity': { useSessionActivity() {} }, '@/features/push-notifications': { usePushSessionSync() {} },
    '@/features/messaging': { MessagingRealtimeProvider: pass }, './AppShell.module.scss': { default: {} },
    '@/features/auth/username-setup': { UsernameSetup: () => { setup.h.render(); return 'username form'; } },
  });
  function renderTree(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (Array.isArray(node)) return node.map(renderTree).join('');
    if (!React.isValidElement(node)) return String(node);
    if (typeof node.type === 'function') return renderTree(node.type(node.props));
    return renderTree(node.props.children);
  }
  children = React.createElement(CallbackPage);
  shell.bind(() => renderTree(React.createElement(AppShell, null, children)));
  assert.equal(shell.render(), 'username form');
  let view = setup.h.render(); view.setUserName('Alice'); view = setup.h.render(); view.submit();
  // The observer can see the server commit before this PUT response reaches the hook.
  setup.client.setQueryData(['me'], me('A', false));
  assert.equal(shell.render(), 'username form');
  finishSave(); await setup.h.settle();
  assert.deepEqual(setup.calls.filter((call) => call[0] === 'route'), [['route', '/ru/profile/7']]);
  assert.equal(shell.render(), 'username form');
  await callback.settle();
  assert.equal(callbackMounts, 0);
  assert.deepEqual(callbackRoutes, []);
  // Next commits both the pathname and the new children only after loading the destination.
  pathname = '/ru/profile/7'; children = 'profile content';
  assert.equal(shell.render(), 'profile content');
  setup.h.unmount(); shell.unmount(); callback.unmount();
});


test('HeaderNotifications query creation cannot update UsernameSetup during its render', async () => {
  const f = fixture();
  f.h.whileSiblingRenders(() => {
    f.client.getQueryCache().build(f.client, { queryKey: ['notifications', 'A'] });
    f.client.setQueryData(['notifications', 'A'], []);
  });
  assert.equal(f.h.renderStateWrites(), 0, 'unrelated notification events must not call setup state setters');
  assert.equal((await f.h.settle()).ready, true);
  f.h.unmount();
});


test('Header me observer creation cannot synchronously update UsernameSetup', async () => {
  const f = fixture();
  let observer;
  f.h.whileSiblingRenders(() => {
    observer = new QueryObserver(f.client, { queryKey: ['me'], queryFn: async () => me() });
    observer.setOptions({ queryKey: ['me'], staleTime: 1000 });
  });
  assert.equal(f.h.renderStateWrites(), 0, 'me observer lifecycle must not set state while Header renders');
  assert.equal((await f.h.settle()).ready, true);
  observer.destroy(); f.h.unmount();
});

test('me data events defer React writes while actor invalidation stays synchronous', async () => {
  const f = fixture({ initialUnknown: true });
  f.h.whileSiblingRenders(() => f.client.setQueryData(['me'], me()));
  assert.equal(f.h.renderStateWrites(), 0);
  let view = await f.h.settle(); assert.equal(view.ready, true);
  view.setUserName('Alice'); view = f.h.render();
  f.h.whileSiblingRenders(() => {
    f.client.setQueryData(['me'], me('B'));
    f.client.setQueryData(['me'], me());
    view.submit();
  });
  assert.deepEqual(f.calls, [], 'an A→B→A transition must block PUT immediately');
  assert.equal(f.h.renderStateWrites(), 0);
  view = await f.h.settle(); assert.equal(view.ready, false); assert.equal(view.error, 'changed');
  f.h.unmount();
});

test('queued readiness notification cannot update an unmounted setup', async () => {
  const f = fixture({ initialUnknown: true });
  const before = f.h.stateWrites();
  f.client.setQueryData(['me'], me());
  f.h.unmount();
  await new Promise(setImmediate);
  assert.equal(f.h.stateWrites(), before);
});
