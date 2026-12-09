import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {messagingFixture} from './messaging-context.fixture';
import {MessagingEventsService} from '../src/modules/messaging/messaging-events.service';

test('hidden conversations remain private, deliver messages and preserve unread receipts',async()=>messagingFixture(async({actors,messages,conversationId,request,pool,app})=>{
 const url=`/conversations/${conversationId}/preferences`;
 assert.equal((await request(2,'PATCH',url,{hidden:true})).status,404);
 assert.equal((await request(0,'PATCH',url,{hidden:'yes'})).status,400);
 assert.equal((await request(0,'PATCH',url,{hidden:true},{Origin:'https://foreign.test'})).status,403);
 assert.equal((await request(0,'PATCH',url,{hidden:true})).status,200);
 const hints:string[]=[];const unsubscribe=app.get(MessagingEventsService).subscribe(actors[0].id,hint=>hints.push(hint.conversationId!));
 try {
  const incoming=await messages.append(actors[1].id,conversationId,randomUUID(),'Hidden incoming');
  assert.ok(hints.includes(conversationId));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1',[incoming.id])).rows[0].n,0);
  assert.equal((await (await request(0,'GET','/conversations')).json()).items.length,0);
  const hidden=await (await request(0,'GET','/conversations?folder=hidden')).json();assert.equal(hidden.items[0].id,conversationId);assert.equal(hidden.items[0].unreadCount,1);
  assert.equal((await (await request(0,'GET','/unread')).json()).count,0);
  assert.equal((await (await request(1,'GET','/conversations')).json()).items.length,1);
  const detail=await (await request(0,'GET',`/conversations/${conversationId}`)).json();assert.ok(detail.settings.hiddenAt);
  assert.equal((await request(0,'PATCH',url,{hidden:false})).status,200);
  assert.equal((await (await request(0,'GET','/unread')).json()).count,1);
  assert.equal((await pool.query('SELECT read_at FROM message_receipts WHERE message_id=$1',[incoming.id])).rows[0].read_at,null);
 } finally {unsubscribe();}
}));

test('mute suppresses new notices but preserves receipts, expiry, forwards and actor hints',async()=>messagingFixture(async({actors,messages,conversationId,request,pool,app})=>{
 const url=`/conversations/${conversationId}/preferences`;
 for(const body of [{mute:{}},{mute:{seconds:1}},{mute:{until:'2020-01-01T00:00:00Z'}},{mute:{seconds:3600,until:'2099-01-01T00:00:00Z'}},{mute:true}])assert.equal((await request(0,'PATCH',url,body)).status,400);
 const response=await request(0,'PATCH',url,{mute:{seconds:3600}});assert.equal(response.status,200);const changed=await response.json();assert.ok(Date.parse(changed.settings.muteUntil)>Date.now()+3500000);
 const hints:string[]=[];const unsubscribe=app.get(MessagingEventsService).subscribe(actors[0].id,hint=>hints.push(hint.conversationId!));
 try{
  const original=await messages.append(actors[1].id,conversationId,randomUUID(),'Muted');
  const forwarded=await request(1,'POST',`/conversations/${conversationId}/forward`,{messageId:original.id,clientMessageId:randomUUID()});assert.equal(forwarded.status,200);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications WHERE recipient_id=$1',[actors[0].id])).rows[0].n,0);
  assert.ok(hints.length>=2);assert.equal((await (await request(0,'GET','/unread')).json()).count,2);
  await pool.query("UPDATE conversation_preferences SET mute_until=now()-interval '1 second' WHERE account_id=$1",[actors[0].id]);
  await messages.append(actors[1].id,conversationId,randomUUID(),'After expiry');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications WHERE recipient_id=$1',[actors[0].id])).rows[0].n,1);
  const forever=await (await request(0,'PATCH',url,{mute:'forever'})).json();assert.equal(forever.settings.mutedForever,true);assert.equal(forever.settings.muteUntil,null);
  const clear=await (await request(0,'PATCH',url,{mute:null})).json();assert.equal(clear.settings.mutedForever,false);assert.equal(clear.settings.muteUntil,null);
 }finally{unsubscribe();}
}));

test('chat pins cap at three across concurrent tabs and never duplicate cursor pages',async()=>messagingFixture(async({actors,messages,conversationId,request,pool})=>{
 const ids=[conversationId];
 for(let i=1;i<24;i++){
  const {rows:[account]}=await pool.query('INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',[`${randomUUID()}@example.test`]);
  await pool.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)',[account.id,`PinPeer${i}`]);
  ids.push((await messages.getOrCreate(actors[0].id,account.id)).id);
 }
 const results=await Promise.all(ids.slice(0,4).map(id=>request(0,'PATCH',`/conversations/${id}/preferences`,{pinned:true})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,200,200,409]);
 const first=await (await request(0,'GET','/conversations')).json();assert.equal(first.items.filter((c:{settings:{pinnedAt:string|null}})=>c.settings.pinnedAt).length,3);assert.ok(first.nextCursor);
 const second=await (await request(0,'GET','/conversations?cursor='+encodeURIComponent(first.nextCursor))).json();
 const all=[...first.items,...second.items];assert.equal(all.length,24);assert.equal(new Set(all.map((c:{id:string})=>c.id)).size,24);
 const pinned=first.items[0].id;
 assert.equal((await request(0,'PATCH',`/conversations/${pinned}/preferences`,{pinned:true})).status,200);
 await request(0,'PATCH',`/conversations/${pinned}/preferences`,{hidden:true});
 const hidden=await (await request(0,'GET','/conversations?folder=hidden')).json();assert.equal(hidden.items[0].id,pinned);assert.ok(hidden.items[0].settings.pinnedAt);
 assert.equal((await request(0,'GET','/conversations?folder=hidden&cursor='+encodeURIComponent(first.nextCursor))).status,400);
 assert.equal((await request(1,'PATCH',`/conversations/${conversationId}/preferences`,{pinned:true})).status,200);
}));

test('a committed mute wins against a sender waiting on the recipient lock',async()=>messagingFixture(async({actors,messages,conversationId,pool})=>{
 const editor=await pool.connect();let sent:ReturnType<typeof messages.append>|undefined;
 try {
  await editor.query('BEGIN');
  await editor.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE',[actors[0].id]);
  await editor.query('INSERT INTO conversation_preferences(account_id,conversation_id,muted_forever) VALUES($1,$2,true)',[actors[0].id,conversationId]);
  sent=messages.append(actors[1].id,conversationId,randomUUID(),'Concurrent muted delivery');
  let waiting=false;
  for(let i=0;i<100;i++){
   const {rows:[row]}=await pool.query("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FOR NO KEY UPDATE%') AS waiting");
   if(row.waiting){waiting=true;break;}await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.ok(waiting,'sender must wait for the preference transaction');
  await editor.query('COMMIT');
  const message=await sent;
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1',[message.id])).rows[0].n,0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_receipts WHERE message_id=$1',[message.id])).rows[0].n,1);
 }finally{await editor.query('ROLLBACK');editor.release();await sent?.catch(()=>{});}
}));
