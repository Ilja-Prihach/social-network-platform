import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../src/config/env';

const base = { DATABASE_URL: 'postgresql://test@127.0.0.1:55432/test' };
const keys = {
  GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'not-a-real-secret',
};

test('Google remains optional without changing the existing default config shape', () => {
  assert.equal('googleOAuth' in readConfig(base), false);
});

test('Google config uses backend credentials and a fixed callback on the trusted origin', () => {
  for (const origin of ['http://localhost:3000', 'https://social.example.test']) {
    assert.deepEqual(readConfig({ ...base, ...keys, PUBLIC_WEB_URL: origin }), {
      ...readConfig({ ...base, PUBLIC_WEB_URL: origin }),
      googleOAuth: {
        clientId: keys.GOOGLE_CLIENT_ID,
        clientSecret: keys.GOOGLE_CLIENT_SECRET,
        webOrigin: origin,
        callbackUrl: `${origin}/api/v1/auth/google/callback`,
      },
    });
  }
});

test('partial, empty or unsafe Google configuration fails without exposing supplied values', () => {
  for (const supplied of [
    { GOOGLE_CLIENT_ID: keys.GOOGLE_CLIENT_ID },
    { GOOGLE_CLIENT_SECRET: keys.GOOGLE_CLIENT_SECRET },
    { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' },
    keys,
    { ...keys, PUBLIC_WEB_URL: 'http://social.example.test' },
    { ...keys, PUBLIC_WEB_URL: 'https://social.example.test/other' },
    { ...keys, PUBLIC_WEB_URL: 'http://localhost:3000', GOOGLE_CLIENT_ID: ' id-with-space' },
    { ...keys, PUBLIC_WEB_URL: 'http://localhost:3000', GOOGLE_CLIENT_SECRET: 'secret\nvalue' },
  ]) {
    assert.throws(() => readConfig({ ...base, ...supplied }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message.includes(keys.GOOGLE_CLIENT_SECRET), false);
      assert.equal(error.message.includes(keys.GOOGLE_CLIENT_ID), false);
      assert.equal(error.message.includes('secret\nvalue'), false);
      return true;
    });
  }
});
