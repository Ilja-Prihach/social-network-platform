import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import {
  assertSessionMutation,
  assertSessionOrigin,
  readSessionSecret,
  sessionCookie,
  sessionCookieName,
  validateLogin,
} from '../src/modules/identity/session-http';
import { PublicHttpError } from '../src/shared/public-http-error';

const origin = 'http://localhost:3000';
const csrfHeaders = {
  origin,
  'x-csrf-protection': '1',
  'content-type': 'application/json; charset=utf-8',
};

function status(expected: number) {
  return (error: unknown) => error instanceof PublicHttpError && error.getStatus() === expected;
}

test('session secret parser accepts only one canonical cookie and ignores other cookies', () => {
  const secret = randomBytes(32).toString('base64url');
  assert.equal(readSessionSecret(`other=one; session=${secret}; legacy=two`, 'session'), secret);
  for (const header of [
    undefined,
    'legacy=secret',
    `session=${secret}; session=${secret}`,
    `session=${secret}=`,
    `session=${secret.slice(0, -1)}B`,
    'session=short',
    `session=${secret}; session=invalid`,
  ]) {
    assert.equal(readSessionSecret(header, 'session'), undefined);
  }
  assert.equal(readSessionSecret(`__Host-session=${secret}`, 'session'), undefined);
});

test('persistent session cookie is host-only, HttpOnly and cannot outlive database expiry', () => {
  const secret = randomBytes(32).toString('base64url');
  const expiry = new Date(Date.now() + 90 * 86400000);
  const cookie = sessionCookie('https://example.test', secret, expiry);
  assert.equal(sessionCookieName(origin), 'session');
  assert.equal(sessionCookieName('https://example.test'), '__Host-session');
  assert.match(cookie, /^__Host-session=/);
  for (const attribute of ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Secure']) {
    assert.ok(cookie.includes(attribute));
  }
  assert.equal(cookie.includes('Domain='), false);
  const seconds = Number(cookie.match(/Max-Age=(\d+)/)?.[1]);
  assert.ok(seconds > 0 && seconds <= 90 * 86400);
  assert.ok(new Date(cookie.split('Expires=')[1]).getTime() <= expiry.getTime());
  assert.equal(sessionCookie(origin, secret, expiry).includes('Secure'), false);
  const cleared = sessionCookie('https://example.test');
  assert.match(cleared, /^__Host-session=;/);
  assert.ok(cleared.includes('Max-Age=0'));
  assert.ok(cleared.includes('Secure'));
});

test('mutations require exact configured Origin and custom header regardless of forwarded headers', () => {
  assert.doesNotThrow(() =>
    assertSessionOrigin(
      { ...csrfHeaders, 'content-type': 'multipart/form-data; boundary=test' },
      origin,
    ),
  );
  assert.throws(
    () =>
      assertSessionMutation(
        { ...csrfHeaders, 'content-type': 'multipart/form-data; boundary=test' },
        origin,
      ),
    status(415),
  );
  assert.doesNotThrow(() => assertSessionMutation(csrfHeaders, origin));
  for (const headers of [
    { ...csrfHeaders, origin: undefined },
    { ...csrfHeaders, origin: 'null' },
    { ...csrfHeaders, origin: `${origin}/` },
    { ...csrfHeaders, origin: 'https://attacker.test', 'x-forwarded-host': 'localhost:3000' },
    { ...csrfHeaders, origin: 'http://localhost:3001' },
    { ...csrfHeaders, 'x-csrf-protection': undefined },
    { ...csrfHeaders, 'x-csrf-protection': ['1', '1'] },
  ]) {
    assert.throws(() => assertSessionMutation(headers, origin), status(403));
  }
  for (const contentType of [undefined, 'text/plain', 'application/x-www-form-urlencoded']) {
    assert.throws(
      () => assertSessionMutation({ ...csrfHeaders, 'content-type': contentType }, origin),
      status(415),
    );
  }
});

test('login preserves email/password exactly and validates bounds without imposing signup rules', () => {
  assert.deepEqual(
    validateLogin({ email: 'User@EXAMPLE.test', password: ' a ', unrelated: true }),
    {
      email: 'User@EXAMPLE.test',
      password: ' a ',
    },
  );
  assert.equal(validateLogin({ email: 'user@example.test', password: 'a' }).password, 'a');
  for (const body of [
    null,
    [],
    'text',
    {},
    { email: ' user@example.test', password: 'password1' },
    { email: 'юзер@example.test', password: 'password1' },
    { email: 'user@example.test', password: '' },
    { email: 'user@example.test', password: 123456789 },
    { email: 'user@example.test', password: 'я'.repeat(513) },
    { email: 'user@example.test', password: '\ud800' },
  ]) {
    assert.throws(() => validateLogin(body), status(400));
  }
});
