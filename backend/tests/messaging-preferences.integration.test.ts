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
