import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PasswordHasher } from '../src/modules/identity/password-hasher';

test('password hashes have independent salts and require the exact original password', async () => {
  const hasher = new PasswordHasher();
  const password = ' Пример password 123! ';
  const first = await hasher.hash(password);
  const second = await hasher.hash(password);
  assert.notEqual(first, second);
  assert.equal(first.includes(password), false);
  assert.match(first, /^scrypt\$131072\$8\$1\$/);
  assert.equal(await hasher.verify(password, first), true);
  assert.equal(await hasher.verify(password.trim(), first), false);
  assert.equal(await hasher.verify(' Пример Password 123! ', second), false);
});

test('malformed hashes and unsupported work factors are rejected without derivation', async () => {
  const hasher = new PasswordHasher();
  const salt = Buffer.alloc(16).toString('base64url');
  const key = Buffer.alloc(64).toString('base64url');
  for (const encoded of [
    '',
    'plain-password',
    `scrypt$999999999$8$1$${salt}$${key}`,
    `scrypt$131072$8$1$${salt}=$${key}`,
    `scrypt$131072$8$1$short$${key}`,
    `scrypt$131072$8$1$${salt}$short`,
    `scrypt$131072$8$1$${salt}$${key}A`,
    `scrypt$131072$8$1$${salt}$${key}\n`,
    `scrypt$131072$8$1$${salt.slice(0, -1)}B$${key}`,
  ]) {
    assert.equal(await hasher.verify('password', encoded), false);
  }
});

test('password input is bounded in UTF-8 bytes without silently replacing malformed Unicode', async () => {
  const hasher = new PasswordHasher();
  for (const password of ['', 'a'.repeat(1025), 'я'.repeat(513), '\ud800']) {
    await assert.rejects(hasher.hash(password), {
      message: 'Password must be valid Unicode, nonempty and at most 1024 UTF-8 bytes',
    });
    assert.equal(await hasher.verify(password, 'invalid-hash'), false);
  }
});

test('hash and verify share a bounded budget and release it after completion', async () => {
  const hasher = new PasswordHasher();
  const dummy = `scrypt$131072$8$1$${Buffer.alloc(16).toString('base64url')}$${Buffer.alloc(64).toString('base64url')}`;
  const hashing = hasher.hash('password123');
  const verification = hasher.verify('wrong password', dummy);
  await assert.rejects(hasher.hash('another123'), (error: unknown) => {
    return (
      typeof error === 'object' &&
      error !== null &&
      'getStatus' in error &&
      typeof error.getStatus === 'function' &&
      error.getStatus() === 429
    );
  });
  await assert.rejects(hasher.verify('another123', dummy));
  const [encoded] = await Promise.all([hashing, verification]);
  assert.equal(await hasher.verify('password123', encoded), true);
});
