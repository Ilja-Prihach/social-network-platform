import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(path, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    exports,
    require: (id) => (id in mocks ? mocks[id] : require(id)),
    TextEncoder,
    URLSearchParams,
    Buffer,
  });
  return exports;
}
test('recovery adapters call same-origin Nest mutations with CSRF and preserve structured errors', async () => {
  const calls = [];
  const error = { status: 400, data: { error: { code: 'INVALID_RECOVERY_CODE' } } };
  const api = load('src/entities/auth/api/authApi.ts', {
    '@/shared/api/baseApi': {
      baseApi: async (...args) => {
        calls.push(args);
        if (args[0].endsWith('new-password')) throw error;
      },
    },
  });
  await api.recoverPassword({ email: 'User@example.test', locale: 'ru', recaptcha: 'test' });
  assert.equal(calls[0][0], '/api/v1/auth/password-recovery');
  assert.equal(calls[0][1].headers['X-CSRF-Protection'], '1');
  assert.equal(calls[0][1].body.locale, 'ru');
  assert.equal(calls[0][1].body.baseUrl, undefined);
  await assert.rejects(
    api.createNewPassword({ newPassword: 'Password1', recoveryCode: 'test' }),
    (value) => value === error,
  );
  assert.equal(calls[1][0], '/api/v1/auth/new-password');
  assert.equal(calls[1][1].headers['X-CSRF-Protection'], '1');
});
test('recovery password policy accepts Unicode registration passwords and rejects invalid text', () => {
  const { validRecoveryPassword } = load(
    'src/features/auth/forgot-password/model/recoveryPassword.ts',
  );
  for (const password of ['Password1', 'Привет１２３🙂', 'a1' + 'x'.repeat(1022)])
    assert.equal(validRecoveryPassword(password), true);
  for (const password of [
    'short1',
    'abcdefgh',
    '12345678',
    'a1' + 'x'.repeat(1023),
    'abc12345\ud800',
  ])
    assert.equal(validRecoveryPassword(password), false);
});
test('recovery error mapping uses stable server codes with a neutral fallback', () => {
  const { recoveryErrorKey } = load('src/entities/auth/api/recoveryErrors.ts');
  assert.equal(
    recoveryErrorKey({ status: 429, data: { error: { code: 'RATE_LIMITED' } } }),
    'rateLimited',
  );
  assert.equal(
    recoveryErrorKey({ status: 400, data: { error: { code: 'INVALID_RECOVERY_CODE' } } }),
    'invalidLink',
  );
  assert.equal(recoveryErrorKey(new Error('User not found')), 'failed');
});

test('reset cache cleanup preserves another actor and ignores a late actor switch', async () => {
  const { QueryClient } = require('@tanstack/react-query');
  const client = new QueryClient();
  let auth;
  let resolveMe;
  let reads = 0;
  const hooks = load('src/features/auth/forgot-password/model/useCreateNewPassword.ts', {
    '@tanstack/react-query': { useQueryClient: () => client, useMutation: (options) => options },
    '@/entities/auth/api/authApi': { createNewPassword: async () => {} },
    '@/entities/user/api/me': {
      getMe: () => {
        reads++;
        return new Promise((done) => {
          resolveMe = done;
        });
      },
    },
    '@/features/auth/model/store': {
      useAuthStore: (selector) =>
        selector({
          setAuth: (value) => {
            auth = value;
          },
        }),
    },
  });
  const options = hooks.useCreateNewPassword();
  client.setQueryData(['me'], { userId: 'owner' });
  client.setQueryData(['private', 'owner'], { secret: 'test' });
  let context = options.onMutate();
  let work = options.onSuccess(undefined, {}, context);
  resolveMe(null);
  await work;
  assert.equal(client.getQueryData(['me']), null);
  assert.equal(client.getQueryData(['private', 'owner']), undefined);
  assert.equal(auth, false);
  client.setQueryData(['me'], { userId: 'owner' });
  context = options.onMutate();
  client.setQueryData(['me'], { userId: 'other' });
  client.setQueryData(['private', 'other'], { value: 1 });
  await options.onSuccess(undefined, {}, context);
  assert.equal(reads, 1);
  assert.equal(client.getQueryData(['me']).userId, 'other');
  context = options.onMutate();
  work = options.onSuccess(undefined, {}, context);
  client.setQueryData(['me'], { userId: 'newer' });
  resolveMe(null);
  await work;
  assert.equal(client.getQueryData(['me']).userId, 'newer');
  assert.ok(client.getQueryData(['private', 'other']));
  client.clear();
});

test('temporary me failure preserves the active actor and schedules revalidation', async () => {
  const { QueryClient } = require('@tanstack/react-query');
  const client = new QueryClient();
  let authCalls = 0;
  client.setQueryData(['me'], { userId: 'other' });
  client.setQueryData(['private', 'other'], { value: 1 });
  const hooks = load('src/features/auth/forgot-password/model/useCreateNewPassword.ts', {
    '@tanstack/react-query': { useQueryClient: () => client, useMutation: (options) => options },
    '@/entities/auth/api/authApi': { createNewPassword: async () => {} },
    '@/entities/user/api/me': {
      getMe: async () => {
        throw new Error('test network failure');
      },
    },
    '@/features/auth/model/store': {
      useAuthStore: (selector) => selector({ setAuth: () => authCalls++ }),
    },
  });
  const options = hooks.useCreateNewPassword();
  await options.onSuccess(undefined, {}, options.onMutate());
  assert.equal(client.getQueryData(['me']).userId, 'other');
  assert.ok(client.getQueryData(['private', 'other']));
  assert.equal(authCalls, 0);
  assert.equal(client.getQueryState(['me']).isInvalidated, true);
  client.clear();
});
