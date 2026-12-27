import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, imports = {}, fetch) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { exports, require: (id) => imports[id], URL, fetch });
  return exports;
}

test('Google adapters use Nest paths, CSRF, minimal payloads and no browser token transport', async () => {
  const calls = [];
  const responses = [
    { authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=opaque' },
    { email: 'Existing@example.test' },
    null,
  ];
  const { baseApi } = load('src/shared/api/baseApi.ts', {}, async (url, options) => {
    calls.push({ url, options });
    return { ok: true, text: async () => JSON.stringify(responses.shift()) };
  });
  const api = load('src/entities/auth/api/googleOAuthApi.ts', { '@/shared/api/baseApi': { baseApi } });
  assert.equal((await api.startGoogleSignIn('ru')).authorizationUrl, 'https://accounts.google.com/o/oauth2/v2/auth?state=opaque');
  assert.equal((await api.getPendingGoogleLink()).email, 'Existing@example.test');
  await api.linkGoogleAccount('ExistingPassword1');
  assert.deepEqual(calls.map(({ url }) => url), [
    '/api/v1/auth/google/start', '/api/v1/auth/google/link', '/api/v1/auth/google/link',
  ]);
  assert.deepEqual(calls.map(({ options }) => options.method), ['POST', 'GET', 'POST']);
  assert.equal(calls[0].options.headers['X-CSRF-Protection'], '1');
  assert.equal(calls[2].options.headers['X-CSRF-Protection'], '1');
  assert.deepEqual(JSON.parse(calls[0].options.body), { locale: 'ru' });
  assert.deepEqual(JSON.parse(calls[2].options.body), { password: 'ExistingPassword1' });
  assert.equal(calls[1].options.body, undefined);
});

test('only the Google authorization endpoint can become a document redirect', async () => {
  for (const authorizationUrl of [
    'https://evil.test/o/oauth2/v2/auth', 'javascript:alert(1)',
    'http://accounts.google.com/o/oauth2/v2/auth',
    'https://accounts.google.com.evil.test/o/oauth2/v2/auth',
    'https://accounts.google.com/other',
    'https://user:password@accounts.google.com/o/oauth2/v2/auth',
    'https://accounts.google.com/o/oauth2/v2/auth#fragment',
    null, undefined,
  ]) {
    const api = load('src/entities/auth/api/googleOAuthApi.ts', {
      '@/shared/api/baseApi': { baseApi: async () => ({ authorizationUrl }) },
    });
    await assert.rejects(api.startGoogleSignIn('en'));
  }
});

test('structured Nest errors stay available for localized UI and link reads reject malformed payloads', async () => {
  const failure = { status: 429, data: { error: { code: 'GOOGLE_LINK_LIMIT' } } };
  const api = load('src/entities/auth/api/googleOAuthApi.ts', {
    '@/shared/api/baseApi': { baseApi: async () => { throw failure; } },
  });
  await assert.rejects(api.linkGoogleAccount('WrongPassword1'), (error) => error === failure);
  for (const payload of [null, {}, { email: '' }, { email: 123 }]) {
    const malformed = load('src/entities/auth/api/googleOAuthApi.ts', {
      '@/shared/api/baseApi': { baseApi: async () => payload },
    });
    await assert.rejects(malformed.getPendingGoogleLink());
  }
});

test('callback outcomes use a closed list and cannot interpret provider codes as success', () => {
  const { parseGoogleOutcome } = load('src/entities/auth/api/googleOAuthApi.ts');
  for (const outcome of ['success', 'link', 'cancelled', 'expired', 'failed']) {
    assert.equal(parseGoogleOutcome(outcome), outcome);
  }
  for (const outcome of [null, '', 'code', 'SUCCESS', 'https://evil.test', 'success&code=secret']) {
    assert.equal(parseGoogleOutcome(outcome), 'failed');
  }
});
