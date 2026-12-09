import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {messagingFixture} from './messaging-context.fixture';

test('message pins are shared, actor-visible, live and independent of personal hiding',async()=>messagingFixture(async({actors,messages,conversationId,request,pool})=>{
 const source=await messages.append(actors[0].id,conversationId,randomUUID(),'Pinned original');
 const url=`/conversations/${conversationId}/messages/${source.id}/pin`,list=`/conversations/${conversationId}/pins`;
 assert.equal((await request(2,'PUT',url)).status,404);
 assert.equal((await request(0,'PUT',url,{spoof:true})).status,400);
 assert.equal((await request(0,'PUT',url,{}, {'X-Expected-Viewer':actors[1].id})).status,409);
 for(let i=0;i<2;i++)assert.equal((await request(0,'PUT',url)).status,200);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM conversation_message_pins')).rows[0].n,1);
 let result=await (await request(1,'GET',list)).json();assert.equal(result.items[0].isPinned,true);assert.equal(result.items[0].text,'Pinned original');
 await messages.edit(actors[0].id,conversationId,source.id,'Current text',0);
 result=await (await request(1,'GET',list)).json();assert.equal(result.items[0].text,'Current text');
 await messages.remove(actors[0].id,conversationId,source.id,'self');
 assert.equal((await (await request(0,'GET',list)).json()).items.length,0);
 assert.equal((await (await request(1,'GET',list)).json()).items.length,1);
 assert.equal((await request(0,'PUT',url)).status,404);
 for(let i=0;i<2;i++)assert.equal((await request(1,'DELETE',url)).status,200);
 assert.equal((await (await request(1,'GET',list)).json()).items.length,0);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n,1,'pin does not create a bell notice');
}));

test('bounded pin pagination, foreign cursors and concurrent deletion preserve canonical visibility',async()=>messagingFixture(async({actors,messages,conversationId,request,pool})=>{
 const ids:string[]=[];
 for(let i=0;i<23;i++){
  const source=await messages.append(actors[0].id,conversationId,randomUUID(),`Pin ${i}`);ids.push(source.id);
  assert.equal((await request(0,'PUT',`/conversations/${conversationId}/messages/${source.id}/pin`)).status,200);
 }
 const base=`/conversations/${conversationId}/pins`;
 const page=await (await request(0,'GET',base)).json();assert.equal(page.items.length,20);assert.ok(page.nextCursor);
 const next=await (await request(0,'GET',base+'?cursor='+encodeURIComponent(page.nextCursor))).json();
 assert.equal(new Set([...page.items,...next.items].map((m:{id:string})=>m.id)).size,23);
 const foreign=await messages.getOrCreate(actors[0].id,actors[2].id);
 assert.equal((await request(0,'GET',`/conversations/${foreign.id}/pins?cursor=`+encodeURIComponent(page.nextCursor))).status,400);
 const target=await messages.append(actors[0].id,conversationId,randomUUID(),'Race');
 const [pin]=await Promise.all([request(1,'PUT',`/conversations/${conversationId}/messages/${target.id}/pin`),messages.remove(actors[0].id,conversationId,target.id,'everyone')]);
 assert.ok([200,404].includes(pin.status));
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM conversation_message_pins WHERE message_id=$1',[target.id])).rows[0].n,0);
}));
