import assert from 'node:assert/strict';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { PushDispatcher } from '../src/modules/push/push-dispatcher';
import { messagingFixture } from './messaging-context.fixture';
import { PushSubscriptionsService } from '../src/modules/push/push-subscriptions.service';
const config={...generateVAPIDKeys(),subject:'mailto:push@example.test'};

test('message and push jobs commit atomically, retry once and respect recipient mute',async()=>messagingFixture(async({actors,app,pool,messages,conversationId})=>{
  await app.get(PushDispatcher).beforeApplicationShutdown();
  const {rows:[session]}=await pool.query('SELECT id FROM sessions WHERE account_id=$1',[actors[1].id]);
  const key=createECDH('prime256v1');key.generateKeys();
  await app.get(PushSubscriptionsService).bind({accountId:actors[1].id,sessionId:session.id},{endpoint:'https://fcm.googleapis.com/fcm/send/outbox',keys:{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},locale:'ru'});
  const attempt=randomUUID(),sent=await messages.append(actors[0].id,conversationId,attempt,'Push once');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,1);
  assert.equal((await messages.append(actors[0].id,conversationId,attempt,'Push once')).id,sent.id);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,1);
  await pool.query('INSERT INTO conversation_preferences(account_id,conversation_id,muted_forever) VALUES($1,$2,true)',[actors[1].id,conversationId]);
  await messages.append(actors[0].id,conversationId,randomUUID(),'Muted');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,1);
  await pool.query('UPDATE conversation_preferences SET muted_forever=false WHERE account_id=$1',[actors[1].id]);
  await pool.query("CREATE FUNCTION reject_push_job() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$; CREATE TRIGGER reject_push_job BEFORE INSERT ON push_deliveries FOR EACH ROW EXECUTE FUNCTION reject_push_job()");
  const failing=randomUUID();
  try {await assert.rejects(messages.append(actors[0].id,conversationId,failing,'Rollback'));}
  finally {await pool.query('DROP TRIGGER reject_push_job ON push_deliveries; DROP FUNCTION reject_push_job()');}
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM messages WHERE client_message_id=$1',[failing])).rows[0].n,0);
},config));


test('forward uses the same durable device job without duplicating a canonical retry',async()=>messagingFixture(async({actors,app,pool,messages,conversationId,request})=>{
  await app.get(PushDispatcher).beforeApplicationShutdown();
  const {rows:[session]}=await pool.query('SELECT id FROM sessions WHERE account_id=$1',[actors[2].id]);
  const key=createECDH('prime256v1');key.generateKeys();
  await app.get(PushSubscriptionsService).bind({accountId:actors[2].id,sessionId:session.id},{endpoint:'https://fcm.googleapis.com/fcm/send/forward',keys:{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},locale:'en'});
  const source=await messages.append(actors[0].id,conversationId,randomUUID(),'Forward push');
  const target=await messages.getOrCreate(actors[0].id,actors[2].id),body={messageId:source.id,clientMessageId:randomUUID()};
  assert.equal((await request(0,'POST',`/conversations/${target.id}/forward`,body)).status,200);
  assert.equal((await request(0,'POST',`/conversations/${target.id}/forward`,body)).status,200);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,1);
},config));
