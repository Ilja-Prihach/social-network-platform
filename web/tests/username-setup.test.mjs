import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { QueryClient } from '@tanstack/react-query';
import ts from 'typescript';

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
  const changed = (a, b) => !a || a.some((value, i) => value !== b[i]);
  function useTestState(initial) {
    const position = index++;
    if (!(position in slots)) slots[position] = typeof initial === 'function' ? initial() : initial;
    return [slots[position], (next) => { slots[position] = typeof next === 'function' ? next(slots[position]) : next; }];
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

