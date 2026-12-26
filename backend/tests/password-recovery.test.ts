import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { RecoveryTokens } from '../src/infrastructure/mail/recovery-tokens';
import { VerificationTokens } from '../src/infrastructure/mail/verification-tokens';
import { RecoveryCaptcha } from '../src/modules/identity/recovery-captcha';
import {
  validateRecoveryCompletion,
  validateRecoveryRequest,
} from '../src/modules/identity/password-recovery.validation';
import { readConfig } from '../src/config/env';

const cfg = {
  webUrl: 'https://example.test',
  smtpUrl: 'smtp://localhost:25',
  from: 'noreply@example.test',
  outboxKey: randomBytes(32).toString('base64'),
};
test('recovery validates command shape, locale and the existing Unicode password policy', () => {
  assert.deepEqual(
    validateRecoveryRequest({
      email: 'User@example.test',
      locale: 'ru',
      baseUrl: 'https://evil.test',
    }),
    { email: 'User@example.test', locale: 'ru', recaptcha: '' },
  );
  for (const body of [
    null,
    [],
    { email: 'bad' },
    { email: 'User@example.test', locale: '../evil' },
    { email: 'User@example.test', recaptcha: 123 },
  ])
    assert.throws(() => validateRecoveryRequest(body));
  const recoveryCode = randomBytes(32).toString('base64url');
  assert.equal(
    validateRecoveryCompletion({ recoveryCode, newPassword: 'Привет１２３🙂' }).newPassword,
    'Привет１２３🙂',
  );
  for (const newPassword of [
    'short1',
    'abcdefgh',
    '12345678',
    'a1' + 'x'.repeat(1024),
    'abc12345\ud800',
  ])
    assert.throws(() => validateRecoveryCompletion({ recoveryCode, newPassword }));
  for (const code of ['', 'a'.repeat(44), 'a'.repeat(42) + '!', 'a'.repeat(42) + 'B'])
    assert.throws(() =>
      validateRecoveryCompletion({ recoveryCode: code, newPassword: 'Password1' }),
    );
});
test('recovery mail is purpose-bound, authenticated and unavailable without config', () => {
  const tokens = new RecoveryTokens(cfg);
  const issued = tokens.create('User@example.test', 'ru');
  const payload = tokens.decrypt(issued.encryptedPayload);
  assert.equal(new URL(payload.link).pathname, '/ru/create-password');
  assert.match(issued.tokenHash, /^[a-f0-9]{64}$/);
  assert.throws(() => new VerificationTokens(cfg).decrypt(issued.encryptedPayload));
  assert.throws(() =>
    tokens.decrypt(new VerificationTokens(cfg).create('User@example.test').encryptedPayload),
  );
  const parts = issued.encryptedPayload.split('.');
  parts[3] = randomBytes(16).toString('base64url');
  assert.throws(() => tokens.decrypt(parts.join('.')));
  for (const value of ['', issued.encryptedPayload + '.extra', 'x'.repeat(8193)])
    assert.throws(() => tokens.decrypt(value));
  assert.throws(() => new RecoveryTokens(null).create('User@example.test', 'en'));
});
test('CAPTCHA fails closed for missing config, rejected token, hostname mismatch and provider error', async () => {
  await new RecoveryCaptcha({ required: false }).verify('');
  await assert.rejects(new RecoveryCaptcha({ required: false }).verify('unexpected'));
  await assert.rejects(new RecoveryCaptcha({ required: true }).verify('token'));
  const captcha = new RecoveryCaptcha({
    required: true,
    secret: 'test-only-secret',
    hostname: 'example.test',
  });
  await assert.rejects(captcha.verify(''));
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, 'https://www.google.com/recaptcha/api/siteverify');
      assert.equal(init?.method, 'POST');
      assert.equal((init?.body as URLSearchParams).get('response'), 'test-token');
      return Response.json({
        success: true,
        hostname: 'example.test',
        challenge_ts: new Date().toISOString(),
      });
    };
    await captcha.verify('test-token');
    for (const result of [
      { success: false },
      { success: true, hostname: 'evil.test', challenge_ts: new Date().toISOString() },
      {
        success: true,
        hostname: 'example.test',
        challenge_ts: new Date(Date.now() - 121000).toISOString(),
      },
      null,
    ]) {
      globalThis.fetch = async () => Response.json(result);
      await assert.rejects(captcha.verify('test-token'));
    }
    globalThis.fetch = async () => {
      throw new Error('test network error');
    };
    await assert.rejects(captcha.verify('test-token'));
  } finally {
    globalThis.fetch = original;
  }
});
test('configured CAPTCHA uses trusted web hostname and remains required without a secret', () => {
  const config = readConfig({
    DATABASE_URL: 'postgresql://test@localhost/test',
    PUBLIC_WEB_URL: 'https://example.test',
    NEXT_PUBLIC_RECAPTCHA_SITE_KEY: 'test-site',
  });
  assert.equal(config.recoveryCaptcha?.required, true);
  assert.equal(config.recoveryCaptcha?.hostname, 'example.test');
  assert.equal(config.recoveryCaptcha?.secret, undefined);
});
