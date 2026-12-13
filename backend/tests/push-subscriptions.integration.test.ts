import assert from 'node:assert/strict';
import { createHash, createECDH, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { messagingFixture } from './messaging-context.fixture';
const config = { ...generateVAPIDKeys(), subject: 'mailto:push@example.test' };

test('push subscription HTTP enforces actor, CSRF, private DTO and explicit browser rebind', async () => messagingFixture(async ({ app, actors }) => {
  const key = createECDH('prime256v1'); key.generateKeys();
  const body = { endpoint: 'https://fcm.googleapis.com/fcm/send/subscription-test', keys: { p256dh: key.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') }, locale: 'ru' };
  const call = (actor: number, method: string, path: string, data?: unknown, extra: Record<string,string> = {}) => fetch(`${awaitHost}/api/v1/push${path}`, {
    method, headers: { Cookie: actors[actor].cookie, Origin: 'http://localhost:3000', 'X-Expected-Viewer': actors[actor].id, 'X-CSRF-Protection': '1', 'Content-Type': 'application/json', ...extra }, body: data === undefined ? undefined : JSON.stringify(data),
  });
  const awaitHost = await app.getUrl();
  assert.equal((await call(0,'PUT','/subscription',body,{Origin:'https://foreign.test'})).status,403);
  assert.equal((await call(0,'PUT','/subscription',body,{'X-Expected-Viewer':actors[1].id})).status,409);
  assert.equal((await call(0,'PUT','/subscription',{...body,endpoint:'https://127.0.0.1/private'})).status,400);
  const response = await call(0,'PUT','/subscription',body); assert.equal(response.status,200);
  const first = await response.json(); assert.deepEqual(Object.keys(first).sort(),['enabled','id']);
  assert.deepEqual(await(await call(0,'PUT','/subscription',body)).json(),first);
  assert.equal((await call(1,'DELETE','/subscription/'+first.id)).status,404);
  const other = await(await call(1,'PUT','/subscription',body)).json(); assert.notEqual(other.id,first.id);
  const hash = createHash('sha256').update(body.endpoint).digest('hex');
  assert.deepEqual(await(await call(0,'GET','/subscription?endpointHash='+hash)).json(),{id:null,enabled:false});
  assert.deepEqual(await(await call(1,'GET','/subscription?endpointHash='+hash)).json(),{id:other.id,enabled:true});
  assert.equal((await call(1,'DELETE','/subscription/'+other.id)).status,204);
  assert.equal((await call(1,'DELETE','/subscription/'+other.id)).status,204);
  assert.deepEqual(await(await call(0,'GET','/configuration')).json(),{available:true,publicKey:config.publicKey});
  assert.deepEqual(await(await call(0,'GET','/preferences')).json(),{showPreview:false,version:0});
  assert.deepEqual(await(await call(0,'PUT','/preferences',{showPreview:true,expectedVersion:0})).json(),{showPreview:true,version:1});
  assert.equal((await call(0,'PUT','/preferences',{showPreview:false,expectedVersion:0})).status,409);
  assert.deepEqual(await(await call(1,'GET','/preferences')).json(),{showPreview:false,version:0});
},config));
