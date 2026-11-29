import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig, readDatabaseUrl } from '../src/config/env';

const databaseUrl = 'postgresql://test@127.0.0.1:55432/test';

test('local defaults and explicit configuration', () => {
  assert.deepEqual(readConfig({ DATABASE_URL: databaseUrl }), {
    port: 4000,
    host: '127.0.0.1',
    databaseUrl,
  });
  assert.deepEqual(readConfig({ PORT: '4100', HOST: '0.0.0.0', DATABASE_URL: databaseUrl }), {
    port: 4100,
    host: '0.0.0.0',
    databaseUrl,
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
