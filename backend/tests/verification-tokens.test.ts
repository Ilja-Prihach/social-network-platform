import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { VerificationTokens } from '../src/infrastructure/mail/verification-tokens';

test('confirmation mail is authenticated, encrypted, randomized and bound to a trusted URL', () => {
  const config = {
    webUrl: 'http://127.0.0.1:3000',
    smtpUrl: 'smtp://127.0.0.1:1025',
    from: 'sender@example.test',
    outboxKey: randomBytes(32).toString('base64'),
  };
  const codec = new VerificationTokens(config);
  const first = codec.create('User@Example.test');
  const second = codec.create('User@Example.test');
  assert.notEqual(first.encryptedPayload, second.encryptedPayload);
  assert.notEqual(first.tokenHash, second.tokenHash);
  const decoded = codec.decrypt(first.encryptedPayload);
  assert.equal(decoded.to, 'User@Example.test');
  const url = new URL(decoded.link);
  assert.equal(url.origin, config.webUrl);
  assert.equal(url.pathname, '/email-verification');
  const secret = url.searchParams.get('code')!;
  assert.equal(Buffer.from(secret, 'base64url').length, 32);
  assert.equal(createHash('sha256').update(secret).digest('hex'), first.tokenHash);
  assert.ok(!first.encryptedPayload.includes(secret));
  assert.ok(!first.encryptedPayload.includes(decoded.to));
  const parts = first.encryptedPayload.split('.');
  const bytes = Buffer.from(parts[2], 'base64url');
  bytes[0] ^= 1;
  parts[2] = bytes.toString('base64url');
  assert.throws(() => codec.decrypt(parts.join('.')));
  assert.throws(() =>
    new VerificationTokens({ ...config, outboxKey: randomBytes(32).toString('base64') }).decrypt(
      first.encryptedPayload,
    ),
  );
  assert.throws(() => codec.decrypt('invalid'));
  assert.throws(() => new VerificationTokens(null).create('user@example.test'));
});
