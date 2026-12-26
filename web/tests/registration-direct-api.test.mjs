import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, imports, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, {
    exports,
    JSON,
    ...globals,
    require(id) {
      assert.ok(id in imports, `Unexpected dependency: ${id}`);
      return imports[id];
    },
  });
  return exports;
}
function adapters(fetch) {
  const imports = {
    '@/shared/api/baseApi': load('src/shared/api/baseApi.ts', {}, { fetch }),
    '@/shared/api/types': load('src/shared/api/types.ts', {}),
  };
  return {
    ...load('src/entities/auth/api/authApi.ts', imports),
    ...load('src/features/emailVerification/api/resendVerification.ts', imports),
    ...load('src/entities/auth/api/registrationErrors.ts', imports),
  };
}
const signup = { userName: 'TestAuthor', email: 'author@example.test', password: 'TestPassword42' };
const requests = [
  { route: 'registration', body: signup, call: (api) => api.signUp(signup), status: 202 },
  {
    route: 'registration-confirmation',
    body: { confirmationCode: 'test-code' },
    call: (api) => api.confirmRegistration({ code: 'test-code' }),
    status: 204,
  },
  {
    route: 'registration-email-resending',
    body: { email: signup.email },
    call: (api) => api.resendVerification(signup.email),
    status: 202,
  },
];

test('three adapters use direct same-origin Nest URLs and preserve JSON/202/empty204', async () => {
  for (const request of requests) {
    const calls = [];
    const api = adapters(async (url, options) => {
      calls.push({ url, options });
      return request.status === 204
        ? new Response(null, { status: 204 })
        : Response.json({ ok: true }, { status: 202 });
    });
    assert.equal(calls.length, 0, 'loading adapters performs no authentication or storage work');
    const result = await request.call(api);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `/api/v1/auth/${request.route}`);
    assert.equal(calls[0].options.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].options.body), request.body);
    assert.deepEqual(Object.keys(calls[0].options.headers), ['Content-Type']);
    assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
    if (request.route === 'registration') assert.deepEqual(result, { ok: true });
    if (request.status === 204) assert.equal(result, null);
    if (request.route === 'registration-email-resending') assert.equal(result, undefined);
  }
});

test('registration retains validation and username errors consumed by existing UI', async () => {
  for (const [status, code, fields] of [
    [400, 'VALIDATION_ERROR', { email: 'Invalid email', password: 'Invalid password' }],
    [409, 'USERNAME_UNAVAILABLE', { userName: 'Username unavailable' }],
  ]) {
    const data = { error: { code, message: 'Check the form', fields } };
    const api = adapters(async () => Response.json(data, { status }));
    await assert.rejects(api.signUp(signup), (error) => {
      assert.equal(error.status, status);
      assert.deepEqual(error.data, data);
      const mapped = api.getRegistrationError(error, 'Fallback');
      assert.equal(mapped.message, data.error.message);
      for (const [field, message] of Object.entries(fields))
        assert.equal(mapped.fields[field], message);
      return true;
    });
  }
});

test('invalid confirmation, rate limit and service errors are never converted into success', async () => {
  for (const request of requests) {
    for (const status of request.status === 204 ? [400, 429, 503] : [429, 503]) {
      const data = { error: { code: 'PUBLIC_ERROR', message: 'Request failed' } };
      let calls = 0;
      const api = adapters(async () => {
        calls++;
        return Response.json(data, { status });
      });
      await assert.rejects(request.call(api), (error) => {
        assert.equal(error.status, status);
        assert.deepEqual(error.data, data);
        return true;
      });
      assert.equal(calls, 1, 'no hidden retries or token refresh');
    }
  }
});

test('network failures propagate unchanged without extra requests', async () => {
  for (const request of requests) {
    const failure = new Error('Offline');
    let calls = 0;
    const api = adapters(async () => {
      calls++;
      throw failure;
    });
    await assert.rejects(request.call(api), (error) => error === failure);
    assert.equal(calls, 1);
  }
});
