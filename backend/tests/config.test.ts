import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import {
  readConfig,
  readDatabaseUrl,
  readPostImagesDirectory,
  readRegistrationConfig,
} from '../src/config/env';

const databaseUrl = 'postgresql://test@127.0.0.1:55432/test';

test('local defaults and explicit configuration', () => {
  assert.deepEqual(readConfig({ DATABASE_URL: databaseUrl }), {
    port: 4000,
    host: '127.0.0.1',
    databaseUrl,
    postImagesDirectory: resolve(__dirname, '../../var/post-images'),
  });
  assert.deepEqual(readConfig({ PORT: '4100', HOST: '0.0.0.0', DATABASE_URL: databaseUrl }), {
    port: 4100,
    host: '0.0.0.0',
    databaseUrl,
    postImagesDirectory: resolve(__dirname, '../../var/post-images'),
  });
});

test('post image storage requires an absolute path and stays outside compiled output', () => {
  const directory = resolve('/tmp', 'post-images');
  assert.equal(readPostImagesDirectory({ POST_IMAGES_DIRECTORY: directory }), directory);
  for (const value of ['', 'relative/path', ' /tmp/images', '/tmp/images\0'])
    assert.throws(() => readPostImagesDirectory({ POST_IMAGES_DIRECTORY: value }), {
      message: 'POST_IMAGES_DIRECTORY must be an absolute directory path',
    });
});

test('registration configuration is all-or-nothing and never leaks supplied values', () => {
  const valid = {
    PUBLIC_WEB_URL: 'http://localhost:3000',
    SMTP_URL: 'smtp://127.0.0.1:5525',
    MAIL_FROM: 'no-reply@example.test',
    MAIL_OUTBOX_KEY: Buffer.alloc(32, 7).toString('base64'),
  };
  assert.equal(readRegistrationConfig({}), undefined);
  assert.equal(readRegistrationConfig(valid)?.webUrl, 'http://localhost:3000');
  for (const env of [
    { SMTP_URL: valid.SMTP_URL },
    { ...valid, MAIL_OUTBOX_KEY: 'secret-key' },
    { ...valid, PUBLIC_WEB_URL: 'http://external.example.test' },
    { ...valid, PUBLIC_WEB_URL: 'https://user:secret@external.example.test' },
    { ...valid, PUBLIC_WEB_URL: 'https://external.example.test/path' },
    { ...valid, SMTP_URL: 'smtp://localhost:25?debug=true' },
    { ...valid, MAIL_FROM: 'sender@example.test\nBcc: victim@example.test' },
  ])
    assert.throws(() => readRegistrationConfig(env), {
      message:
        'Registration requires valid PUBLIC_WEB_URL, SMTP_URL, MAIL_FROM and a base64 32-byte MAIL_OUTBOX_KEY',
    });
});

test('invalid configuration fails without exposing its value', () => {
  for (const port of ['', '0', '-1', '65536', '4.5', 'secret-value']) {
    assert.throws(() => readConfig({ PORT: port }), {
      message: 'PORT must be an integer between 1 and 65535',
    });
  }
  assert.throws(() => readConfig({ HOST: ' ' }));
});

test('database configuration is required and errors never include the input', () => {
  for (const value of [
    undefined,
    '',
    'secret-value',
    'https://user:secret@localhost/db',
    'postgresql://localhost/db',
    'postgresql://user:secret@localhost',
    ` ${databaseUrl}`,
  ]) {
    assert.throws(() => readDatabaseUrl({ DATABASE_URL: value }), {
      message: 'DATABASE_URL must be a PostgreSQL URL with host, user and database',
    });
  }
  assert.equal(readDatabaseUrl({ DATABASE_URL: databaseUrl }), databaseUrl);
});

test('trusted auth origin is available without SMTP while partial mail settings still fail', () => {
  const config = readConfig({ DATABASE_URL: databaseUrl, PUBLIC_WEB_URL: 'https://example.test' });
  assert.equal(config.webOrigin, 'https://example.test');
  assert.equal(config.registration, undefined);
  assert.equal(readRegistrationConfig({ PUBLIC_WEB_URL: 'http://localhost:3000' }), undefined);
  assert.throws(() =>
    readConfig({
      DATABASE_URL: databaseUrl,
      PUBLIC_WEB_URL: 'https://example.test',
      SMTP_URL: 'smtp://localhost:25',
    }),
  );
  for (const origin of [
    'http://example.test',
    'https://user:secret@example.test',
    'https://example.test/path',
    'null',
  ]) {
    assert.throws(() => readConfig({ DATABASE_URL: databaseUrl, PUBLIC_WEB_URL: origin }));
  }
});
