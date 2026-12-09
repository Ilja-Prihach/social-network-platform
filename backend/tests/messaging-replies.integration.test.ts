import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {messagingFixture} from './messaging-context.fixture';

test('reply context remains actor visible and retries retain their original anchor',async()=>messagingFixture(async({actors,messages,conversationId,request})=>{
 const source=await messages.append(actors[0].id,conversationId,randomUUID(),'Original');
 const url=`/conversations/${conversationId}/messages`,attempt=randomUUID(),body={clientMessageId:attempt,text:'Reply',replyToId:source.id};
 const response=await request(1,'POST',url,body);assert.equal(response.status,200);const reply=await response.json();
 assert.equal(reply.replyTo.id,source.id);assert.equal(reply.replyTo.author.userName,'Context0');assert.equal(reply.replyTo.text,'Original');
 await messages.edit(actors[0].id,conversationId,source.id,'Current original',0);
 const current=await (await request(1,'GET',url)).json();assert.equal(current.items.find((m:{id:string})=>m.id===reply.id).replyTo.text,'Current original');
 const other=await messages.getOrCreate(actors[0].id,actors[2].id);const foreign=await messages.append(actors[0].id,other.id,randomUUID(),'Private');
 assert.equal((await request(1,'POST',url,{...body,clientMessageId:randomUUID(),replyToId:foreign.id})).status,404);
 assert.equal((await request(2,'GET',`${url}/${source.id}/context`)).status,404);
 await messages.remove(actors[1].id,conversationId,source.id,'self');
 const repeated=await request(1,'POST',url,body);assert.equal(repeated.status,200);const canonical=await repeated.json();assert.equal(canonical.id,reply.id);assert.equal(canonical.replyTo.state,'unavailable');assert.equal(canonical.replyTo.text,null);assert.equal(canonical.replyTo.author,null);
 assert.equal((await request(1,'POST',url,{...body,replyToId:foreign.id})).status,409);
 assert.equal((await request(1,'POST',url,{...body,clientMessageId:randomUUID()})).status,404);
 await messages.remove(actors[0].id,conversationId,source.id,'everyone');
 const deleted=await (await request(0,'GET',url)).json();assert.equal(deleted.items.find((m:{id:string})=>m.id===reply.id).replyTo.state,'deleted');
}));

test('old reply navigation uses bounded bidirectional windows and scoped cursors',async()=>messagingFixture(async({actors,messages,pool,conversationId,request})=>{
 const ids:string[]=[];
 for(let i=0;i<75;i++){const m=await messages.append(actors[0].id,conversationId,randomUUID(),`Message ${i}`);ids.push(m.id);await pool.query("UPDATE messages SET created_at='2026-01-01T00:00:00Z'::timestamptz+$2*interval '1 second' WHERE id=$1",[m.id,i]);}
 const base=`/conversations/${conversationId}/messages/${ids[35]}/context`;
 const response=await request(1,'GET',base);assert.equal(response.status,200);const page=await response.json();assert.equal(page.items.length,30);assert.ok(page.items.some((m:{id:string})=>m.id===ids[35]));assert.ok(page.olderCursor);assert.ok(page.newerCursor);
 const older=await (await request(1,'GET',base+`?direction=older&cursor=${encodeURIComponent(page.olderCursor)}`)).json();assert.ok(older.items.length<=30);assert.ok(older.newerCursor);
 assert.equal((await request(1,'GET',base+`?direction=newer&cursor=${encodeURIComponent(page.olderCursor)}`)).status,400);
 await messages.remove(actors[1].id,conversationId,ids[35],'self');assert.equal((await request(1,'GET',base)).status,404);
 const receipt=(await pool.query('SELECT read_at FROM message_receipts WHERE message_id=$1',[ids[34]])).rows[0];assert.equal(receipt.read_at,null,'fetching context does not read messages');
}));
