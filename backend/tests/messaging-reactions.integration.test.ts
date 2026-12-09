import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {messagingFixture} from './messaging-context.fixture';
import {messageEmoji} from '../src/modules/messaging/messaging.validation';

test('message emoji accepts single Unicode sequences beyond the quick catalog',()=>{
 for(const emoji of ['🦊','🧑🏽‍💻','🇺🇦','1️⃣','🏳️‍🌈','👩‍👩‍👧‍👦','❤️','👍🏽'])assert.equal(messageEmoji(emoji),emoji);
 assert.equal(messageEmoji('❤'),'❤️');
 for(const value of ['','hello','a','1','👍👍','👍 hello','x\u200d😀','\u0000','👍'.repeat(100),null,42])assert.throws(()=>messageEmoji(value),{status:400});
});
test('one reaction is replaceable idempotent private and visible in bounded public lists',async()=>messagingFixture(async({actors,messages,request,conversationId,pool})=>{
 const message=await messages.append(actors[0].id,conversationId,randomUUID(),'React here');const url=`/conversations/${conversationId}/messages/${message.id}`;
 for(let i=0;i<2;i++){const response=await request(0,'PUT',url+'/reaction',{emoji:'🧑🏽‍💻'});assert.equal(response.status,200);assert.deepEqual((await response.json()).reactions,[{emoji:'🧑🏽‍💻',count:1}]);}
 const other=await request(1,'PUT',url+'/reaction',{emoji:'🧑🏽‍💻'});assert.equal(other.status,200);assert.equal((await other.json()).reactions[0].count,2);
 const listed=await (await request(0,'GET',url+'/reactions?emoji='+encodeURIComponent('🧑🏽‍💻'))).json();assert.equal(listed.items.length,2);assert.deepEqual(Object.keys(listed.items[0]).sort(),['avatarUrl','emoji','profileId','userName']);
 const changed=await request(0,'PUT',url+'/reaction',{emoji:'🦊'});assert.equal(changed.status,200);const summary=await changed.json();assert.equal(summary.myReaction,'🦊');assert.equal(summary.reactions.length,2);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_reactions WHERE message_id=$1',[message.id])).rows[0].n,2);
 await pool.query('UPDATE accounts SET blocked_at=now() WHERE id=$1',[actors[1].id]);
 const visible=await (await request(0,'GET',url+'/reactions')).json();assert.equal(visible.items.length,1);
 await pool.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1',[actors[1].id]);
 assert.equal((await request(2,'PUT',url+'/reaction',{emoji:'🦊'})).status,404);assert.equal((await request(2,'GET',url+'/reactions')).status,404);
 assert.equal((await request(0,'PUT',url+'/reaction',{emoji:'x'})).status,400);
 assert.equal((await request(0,'PUT',url+'/reaction',{emoji:'🦊'}, {'X-Expected-Viewer':actors[1].id})).status,409);
 assert.equal((await request(0,'PUT',url+'/reaction',{emoji:'🦊'}, {Origin:'https://foreign.test'})).status,403);
 for(let i=0;i<2;i++)assert.equal((await request(0,'DELETE',url+'/reaction')).status,200);
 await messages.remove(actors[1].id,conversationId,message.id,'self');assert.equal((await request(1,'GET',url+'/reactions')).status,404);
 assert.equal((await request(0,'GET',url+'/reactions')).status,200,'peer reaction remains visible');
 const before=(await pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1',[message.id])).rows[0].n;assert.equal(before,1,'no reaction bell notices');
 await messages.remove(actors[0].id,conversationId,message.id,'everyone');assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_reactions WHERE message_id=$1',[message.id])).rows[0].n,0);assert.equal((await request(0,'GET',url+'/reactions')).status,404);
}));
