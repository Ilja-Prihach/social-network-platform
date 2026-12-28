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
const actor = (userId) => ({ userId, profileId: 1, userName: userId, email: `${userId}@example.test`, isBlocked: false });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
function fixture(query = 'result=success', api = {}, locale = 'ru', cold = false) {
  const h = harness(); const client = new QueryClient(); const calls = [];
  if (!cold) client.setQueryData(['me'], actor('A'));
  client.setQueryData(['private', 'A'], 'private');
  const originalCancel = client.cancelQueries.bind(client);
  client.cancelQueries = async (...args) => { calls.push('cancel'); return originalCancel(...args); };
  const oauth = load('src/entities/auth/api/googleOAuthApi.ts', { '@/shared/api/baseApi': {} });
  const mocks = {
    react: h.react, '@tanstack/react-query': { useQueryClient: () => client },
    'next-intlayer': { useLocale: () => ({ locale }) },
    'next/navigation': { useSearchParams: () => new URLSearchParams(query), useRouter: () => router },
    '@/entities/auth/api/googleOAuthApi': { ...oauth,
      getPendingGoogleLink: async () => { calls.push('linkGet'); return api.pending ? api.pending() : { email: 'account@example.test' }; },
      linkGoogleAccount: async (password) => { calls.push(['linkPost', password]); return api.link?.(password); },
    },
    '@/entities/user/api/me': { getMe: async () => { calls.push('me'); return api.me ? api.me() : actor('B'); } },
    '@/features/auth/model/store': { useAuthStore: (select) => select({ setAuth: (value) => calls.push(['auth', value]) }) },
    '@/features/auth/oauth/model/useOauthLogin': { useOauthLogin: () => ({ startGoogleLogin: () => calls.push('start'), googlePending: false }) },
    './useOauthLogin': { useOauthLogin: () => ({ startGoogleLogin: () => calls.push('start'), googlePending: false }) },
  };
  const router = { replace: (url) => calls.push(['replace', url]), refresh: () => calls.push('refresh') };
  const setAuth = (value) => calls.push(['auth', value]);
  mocks['@/features/auth/model/store'] = { useAuthStore: (select) => select({ setAuth }) };
  mocks['@/shared/api/types'] = { isApiError: (error) => typeof error === 'object' && error !== null && 'status' in error && 'data' in error };
  const { useGoogleCallback } = load('src/features/auth/oauth/model/useGoogleCallback.ts', mocks);
  h.bind(useGoogleCallback); h.render(); return { h, client, calls };
}

test('success waits for real me, cancels old queries and clears the previous actor cache', async () => {
  const pending = deferred(); const f = fixture('result=success', { me: () => pending.promise });
  await f.h.settle(); assert.ok(!f.calls.some((call) => Array.isArray(call) && call[0] === 'auth'));
  pending.resolve(actor('B')); await f.h.settle();
  assert.equal(f.client.getQueryData(['me']).userId, 'B');
  assert.equal(f.client.getQueryData(['private', 'A']), undefined);
  assert.ok(f.calls.indexOf('cancel') < f.calls.indexOf('me'));
  assert.deepEqual(f.calls.filter(Array.isArray), [['auth', true], ['replace', '/ru/']]); f.h.unmount();
});

test('link consumes once; transient me failure retries only me and never logs out', async () => {
  let attempts = 0; const f = fixture('result=link', { me: async () => { if (!attempts++) throw { status: 503, data: {} }; return actor('B'); } });
  let view = await f.h.settle(); assert.equal(view.email, 'account@example.test');
  view.onPasswordChange('secret123'); view = f.h.render();
  view.onSubmit(); view.onSubmit(); view = await f.h.settle();
  assert.equal(view.screen, 'retryMe'); assert.equal(view.password, '');
  assert.deepEqual(f.calls.filter((call) => Array.isArray(call) && call[0] === 'linkPost'), [['linkPost', 'secret123']]);
  assert.ok(!f.calls.some((call) => Array.isArray(call) && call[0] === 'auth'));
  view.onRetry(); await f.h.settle();
  assert.equal(f.calls.filter((call) => call === 'me').length, 2);
  assert.equal(f.calls.filter((call) => call === 'linkGet').length, 1);
  assert.equal(f.calls.filter((call) => Array.isArray(call) && call[0] === 'linkPost').length, 1); f.h.unmount();
});

test('password errors preserve link form and clear password; flow expiration stops the form', async () => {
  for (const [status, code, screen, feedback] of [
    [400, 'GOOGLE_LINK_PASSWORD_INVALID', 'link', 'wrongPassword'],
    [429, 'GOOGLE_LINK_LIMIT', 'link', 'rateLimited'],
    [429, 'AUTH_BUSY', 'link', 'rateLimited'],
    [503, 'UNAVAILABLE', 'link', 'unavailable'],
    [400, 'GOOGLE_FLOW_INVALID', 'expired', undefined],
  ]) {
    const f = fixture('result=link', { link: async () => { throw { status, data: { error: { code } } }; } });
    let view = await f.h.settle(); view.onPasswordChange('password8'); view = f.h.render();
    view.onSubmit(); view = await f.h.settle();
    assert.equal(view.screen, screen, code); assert.equal(view.feedback, feedback, code); assert.equal(view.password, '');
    assert.ok(!f.calls.includes('me')); f.h.unmount();
  }
});

test('expired pending-link proof requires a new flow instead of retrying the lookup', async () => {
  const f = fixture('result=link', { pending: async () => {
    throw { status: 400, data: { error: { code: 'GOOGLE_FLOW_INVALID' } } };
  } });
  const view = await f.h.settle();
  assert.equal(view.screen, 'expired');
  view.onRetry(); await f.h.settle();
  assert.equal(f.calls.filter((call) => call === 'linkGet').length, 1);
  assert.ok(!f.calls.includes('me')); f.h.unmount();
});

test('transient pending-link lookup retries lookup and never starts another flow', async () => {
  let count = 0; const f = fixture('result=link', { pending: async () => { if (!count++) throw { status: 503, data: {} }; return { email: 'bound@example.test' }; } });
  let view = await f.h.settle(); assert.equal(view.screen, 'retryLink'); view.onRetry(); view = await f.h.settle();
  assert.equal(view.screen, 'link'); assert.equal(view.email, 'bound@example.test'); assert.ok(!f.calls.includes('start')); f.h.unmount();
});

test('initial me from an empty cache preserves pending link and allows password completion', async () => {
  const pending = deferred();
  const f = fixture('result=link', { pending: () => pending.promise }, 'ru', true);
  await f.h.settle();
  f.client.setQueryData(['me'], actor('A'));
  pending.resolve({ email: 'account@example.test' });
  let view = await f.h.settle();
  assert.equal(view.screen, 'link');
  assert.equal(view.email, 'account@example.test');
  assert.ok(!f.calls.some(Array.isArray));
  view.onPasswordChange('Password1'); view = f.h.render(); view.onSubmit();
  await f.h.settle();
  assert.equal(f.client.getQueryData(['me']).userId, 'B');
  assert.deepEqual(f.calls.filter(Array.isArray), [['linkPost', 'Password1'], ['auth', true], ['replace', '/ru/']]);
  f.h.unmount();
});

test('initial me from an empty cache does not overwrite a cancelled outcome', async () => {
  const f = fixture('result=cancelled', {}, 'ru', true);
  assert.equal((await f.h.settle()).screen, 'cancelled');
  f.client.setQueryData(['me'], actor('A'));
  assert.equal((await f.h.settle()).screen, 'cancelled');
  assert.ok(!f.calls.includes('me')); assert.ok(!f.calls.includes('linkGet'));
  assert.ok(!f.calls.some(Array.isArray)); f.h.unmount();
});

test('cold-cache bootstrap still rejects later actor changes including a resolved guest', async () => {
  for (const initial of [actor('A'), null]) {
    const pending = deferred();
    const f = fixture('result=link', { pending: () => pending.promise }, 'ru', true);
    await f.h.settle(); f.client.setQueryData(['me'], initial);
    assert.equal((await f.h.settle()).screen, 'pending');
    f.client.setQueryData(['me'], actor('C')); f.client.setQueryData(['me'], initial);
    pending.resolve({ email: 'must-not-appear@example.test' });
    const view = await f.h.settle();
    assert.equal(view.screen, 'failed'); assert.equal(view.email, undefined);
    assert.ok(!f.calls.some(Array.isArray)); f.h.unmount();
  }
});

test('late me after actor A→B→A or unmount cannot authenticate, navigate or replace cache', async () => {
  for (const unmount of [false, true]) {
    const pending = deferred(); const f = fixture('result=success', { me: () => pending.promise }); await f.h.settle();
    if (unmount) f.h.unmount(); else { f.client.setQueryData(['me'], actor('C')); f.client.setQueryData(['me'], actor('A')); }
    pending.resolve(actor('B')); await f.h.settle();
    assert.equal(f.client.getQueryData(['me']).userId, 'A'); assert.equal(f.client.getQueryData(['private', 'A']), 'private');
    assert.ok(!f.calls.some(Array.isArray)); f.h.unmount();
  }
});

test('null me never grants auth; outcome parser refuses duplicate, unexpected or provider params', async () => {
  const f = fixture('result=success', { me: async () => null }); assert.equal((await f.h.settle()).screen, 'expired');
  assert.ok(!f.calls.some((call) => Array.isArray(call) && call[0] === 'auth' && call[1])); f.h.unmount();
  for (const [query, expected] of [['result=cancelled', 'cancelled'], ['result=expired', 'expired'], ['result=failed', 'failed'], ['result=unknown', 'failed'], ['result=success&result=link', 'failed'], ['result=success&code=secret', 'failed'], ['code=secret', 'failed'], ['', 'failed']]) {
    const current = fixture(query); assert.equal((await current.h.settle()).screen, expected, query);
    assert.ok(!current.calls.includes('me')); assert.ok(!current.calls.includes('linkGet')); current.h.unmount();
  }
});

test('start forwards six locales, prevents double click and recovers from missing server config', async () => {
  const { default: dictionary } = load('src/features/auth/oauth/oauth.content.ts', { intlayer: { t: (translations) => translations } });
  for (const locale of ['en', 'ru', 'fr', 'es', 'it', 'he']) {
    const h = harness(); const pending = deferred(); const calls = [];
    const intlayer = { useLocale: () => ({ locale }), useDictionary: (value) => ({ failed: { value: value.content.failed[locale] } }) };
    const { useOauthLogin } = load('src/features/auth/oauth/model/useOauthLogin.ts', {
      react: h.react, 'next-intlayer': intlayer, '../oauth.content': { default: dictionary },
      '@/entities/auth/api/googleOAuthApi': { startGoogleSignIn: async (value) => { calls.push(value); await pending.promise; return { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=opaque' }; } },
      '@/shared/ui/Alert': { showAlert: () => calls.push('alert') },
    }, { window: { location: { assign: (url) => calls.push(url) } } });
    h.bind(useOauthLogin); let view = h.render(); view.startGoogleLogin(); view.startGoogleLogin();
    assert.equal(h.render().googlePending, true); assert.deepEqual(calls, [locale]); pending.resolve(); await h.settle();
    assert.deepEqual(calls, [locale, 'https://accounts.google.com/o/oauth2/v2/auth?state=opaque']);
    h.unmount();
    const retry = harness(); const alerts = [];
    const { useOauthLogin: failingHook } = load('src/features/auth/oauth/model/useOauthLogin.ts', {
      react: retry.react, 'next-intlayer': intlayer, '../oauth.content': { default: dictionary },
      '@/entities/auth/api/googleOAuthApi': { startGoogleSignIn: async () => { throw new Error('server OAuth disabled'); } },
      '@/shared/ui/Alert': { showAlert: (message, severity) => alerts.push([message, severity]) },
    }, { window: { location: { assign: () => assert.fail('failure must not redirect') } } });
    retry.bind(failingHook); view = retry.render(); view.startGoogleLogin();
    assert.equal((await retry.settle()).googlePending, false);
    assert.deepEqual(alerts, [[dictionary.content.failed[locale], 'error']], locale); retry.unmount();
  }
});
