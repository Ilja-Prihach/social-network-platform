import assert from 'node:assert/strict';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { readPushConfig } from '../src/config/push-config';
import { readConfig } from '../src/config/env';
import { pushEndpoint } from '../src/modules/push/push-endpoint';
import { PushTransport, pushResult, type PushNetwork } from '../src/modules/push/push-transport';

const keys = generateVAPIDKeys();
const config = { ...keys, subject: 'mailto:push@example.test' };
const env = { PUSH_ENABLED: 'true', VAPID_SUBJECT: config.subject, VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey };
const browser = createECDH('prime256v1');
browser.generateKeys();
const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: browser.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };

test('push is optional and malformed or mismatched private configuration never enables it', () => {
  assert.deepEqual(readPushConfig(env), config);
  assert.equal(readConfig({ DATABASE_URL: 'postgresql://test@localhost/test', ...env }).push?.publicKey, keys.publicKey);
  for (const invalid of [{}, { ...env, PUSH_ENABLED: 'false' }, { ...env, VAPID_PRIVATE_KEY: undefined },
    { ...env, VAPID_PRIVATE_KEY: generateVAPIDKeys().privateKey }, { ...env, VAPID_SUBJECT: 'http://example.test' },
    { ...env, VAPID_SUBJECT: 'mailto:push@example.test?secret=value' }, { ...env, VAPID_PRIVATE_KEY: 'secret' }]) {
    assert.equal(readPushConfig(invalid), undefined);
  }
});

test('only trusted production push service endpoints are accepted', () => {
  for (const value of ['https://web.push.apple.com/id', 'https://updates.push.services.mozilla.com/wpush/v2/id', 'https://a.notify.windows.com/?token=id'])
    assert.ok(pushEndpoint(value));
  for (const value of ['http://fcm.googleapis.com/id', 'https://fcm.googleapis.com.attacker.test/id', 'https://fcm.googleapis.com:444/id',
    'https://user:secret@fcm.googleapis.com/id', 'https://127.0.0.1/id', 'https://localhost/id', 'https://fcm.googleapis.com/id#fragment'])
    assert.throws(() => pushEndpoint(value));
});

test('transport encrypts opaque event, pins checked address and bounds provider options', async () => {
  let calls = 0;
  const network: PushNetwork = {
    resolve: async host => { assert.equal(host, 'fcm.googleapis.com'); return [{ address: '8.8.8.8', family: 4 }]; },
    post: async (url, address, details, signal) => {
      calls++;
      assert.equal(url.host, 'fcm.googleapis.com');
      assert.equal(address.address, '8.8.8.8');
      assert.equal(details.method, 'POST');
      assert.equal(details.headers.TTL, 90);
      assert.equal(details.headers['Content-Encoding'], 'aes128gcm');
      assert.ok(String(details.headers.Authorization).startsWith('vapid '));
      assert.ok(Buffer.isBuffer(details.body));
      assert.equal(details.body!.includes(Buffer.from(event)), false);
      assert.equal(signal.aborted, false);
      return { status: 201 };
    },
  };
  const event = randomUUID();
  assert.deepEqual(await new PushTransport(config, network).send(subscription, event, 90), { kind: 'sent' });
  assert.equal(calls, 1);
  assert.deepEqual(await new PushTransport(undefined, network).send(subscription, event), { kind: 'disabled' });
  assert.deepEqual(await new PushTransport(config, network).send(subscription, 'invalid'), { kind: 'rejected' });
  assert.equal(calls, 1);
});

test('mixed private DNS results and network failure cannot dispatch or leak details', async () => {
  let calls = 0;
  const network: PushNetwork = {
    resolve: async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }],
    post: async () => { calls++; throw new Error('private endpoint and keys must not escape'); },
  };
  assert.deepEqual(await new PushTransport(config, network).send(subscription, randomUUID()), { kind: 'retry', afterSeconds: 30 });
  assert.equal(calls, 0);
  network.resolve = async () => [{ address: '8.8.8.8', family: 4 }];
  assert.deepEqual(await new PushTransport(config, network).send(subscription, randomUUID()), { kind: 'retry', afterSeconds: 30 });
  assert.equal(calls, 1);
});

test('provider errors are classified without redirects or unbounded Retry-After', () => {
  assert.deepEqual(pushResult(201), { kind: 'sent' });
  for (const status of [404, 410]) assert.deepEqual(pushResult(status), { kind: 'gone' });
  for (const status of [301, 307, 400, 401, 403, 413]) assert.deepEqual(pushResult(status), { kind: 'rejected' });
  assert.deepEqual(pushResult(429, '99999999'), { kind: 'retry', afterSeconds: 300 });
  assert.deepEqual(pushResult(503, 'invalid'), { kind: 'retry', afterSeconds: 30 });
  assert.deepEqual(pushResult(503, new Date(60000).toUTCString(), 0), { kind: 'retry', afterSeconds: 60 });
});
