import assert from 'node:assert/strict';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { messagingFixture } from './messaging-context.fixture';
import { PushDispatcher } from '../src/modules/push/push-dispatcher';
import { PushSubscriptionsService } from '../src/modules/push/push-subscriptions.service';
const config={...generateVAPIDKeys(),subject:'mailto:push@example.test'};

test('push leases fence stale workers and retries, mute and expiry remain bounded',{timeout:10000},async()=>messagingFixture(async({actors,app,pool,messages,conversationId})=>{
  await app.get(PushDispatcher).beforeApplicationShutdown();
  const {rows:[session]}=await pool.query('SELECT id FROM sessions WHERE account_id=$1',[actors[1].id]);
  const key=createECDH('prime256v1');key.generateKeys();
  await app.get(PushSubscriptionsService).bind({accountId:actors[1].id,sessionId:session.id},{endpoint:'https://fcm.googleapis.com/fcm/send/worker',keys:{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},locale:'ru'});
  const one=new PushDispatcher(app.get(DatabaseService),config),two=new PushDispatcher(app.get(DatabaseService),config);
  let release!:()=>void,started!:()=>void,calls=0;
  const seen=new Promise<void>(resolve=>{started=resolve;}),wait=new Promise<void>(resolve=>{release=resolve;});
  one.transport.send=async()=>{calls++;started();await wait;return {kind:'retry',afterSeconds:30};};
  two.transport.send=async()=>{calls++;return {kind:'sent'};};
  await messages.append(actors[0].id,conversationId,randomUUID(),'Fence');
  const first=one.drain();await seen;
  await two.drain();assert.equal(calls,1,'live lease is not claimed twice');
  await pool.query("UPDATE push_deliveries SET lease_until=clock_timestamp()-interval '1 second' WHERE status='leased'");
  await two.drain();assert.equal(calls,2,'stale lease is recovered');release();await first;
  assert.equal((await pool.query('SELECT status,attempts FROM push_deliveries')).rows[0].status,'sent','stale retry cannot overwrite new lease result');
  await messages.append(actors[0].id,conversationId,randomUUID(),'Retry');
  one.transport.send=async()=>{calls++;return {kind:'retry',afterSeconds:1};};
  await one.drain();await pool.query("UPDATE push_deliveries SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE status='pending'");
  await one.drain();await pool.query("UPDATE push_deliveries SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE status='pending'");
  await one.drain();
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM push_deliveries WHERE status='failed' AND attempts=3")).rows[0].n,1);
  await messages.append(actors[0].id,conversationId,randomUUID(),'Mute before dispatch');
  await pool.query('INSERT INTO conversation_preferences(account_id,conversation_id,muted_forever) VALUES($1,$2,true)',[actors[1].id,conversationId]);
  const before=calls;await one.drain();assert.equal(calls,before);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM push_deliveries WHERE status='cancelled'")).rows[0].n,1);
  await pool.query('DELETE FROM conversation_preferences WHERE account_id=$1',[actors[1].id]);
  await messages.append(actors[0].id,conversationId,randomUUID(),'Expired');
  await pool.query("UPDATE push_deliveries SET expires_at=clock_timestamp()-interval '1 second' WHERE status='pending'");
  await one.drain();assert.equal(calls,before);
  await one.beforeApplicationShutdown();await two.beforeApplicationShutdown();
},config));


test('disabled push skips append and forward jobs but still expires and cleans the old queue',async()=>messagingFixture(async({actors,app,pool,messages,conversationId,request})=>{
  const {rows:[session]}=await pool.query('SELECT id FROM sessions WHERE account_id=$1',[actors[1].id]);
  const key=createECDH('prime256v1');key.generateKeys();
  const sub=await app.get(PushSubscriptionsService).bind({accountId:actors[1].id,sessionId:session.id},{endpoint:'https://fcm.googleapis.com/fcm/send/disabled',keys:{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')},locale:'ru'});
  const sent=await messages.append(actors[0].id,conversationId,randomUUID(),'Existing subscription, disabled config');
  assert.equal((await request(0,'POST',`/conversations/${conversationId}/forward`,{messageId:sent.id,clientMessageId:randomUUID()})).status,200);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,0,'disabled producers do not grow the queue');
  const {rows:notices}=await pool.query('SELECT id FROM notifications WHERE recipient_id=$1 ORDER BY id',[actors[1].id]);
  for(const [index,notice] of notices.entries())await pool.query(`INSERT INTO push_deliveries(notice_id,subscription_id,status,expires_at,created_at)
    VALUES($1,$2,$3,clock_timestamp()-interval '1 second',clock_timestamp()-interval '2 days')`,[notice.id,sub.id,index?'sent':'pending']);
  const worker=app.get(PushDispatcher);let calls=0;
  worker.transport.send=async()=>{calls++;return {kind:'sent'};};
  await worker.drain();
  assert.equal(calls,0,'disabled transport is never called');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM push_deliveries')).rows[0].n,0,'TTL and terminal retention survive config disable');
}));
