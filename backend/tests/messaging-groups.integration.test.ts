import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { messagingFixture } from './messaging-context.fixture';
import { MessagingReceiptsService } from '../src/modules/messaging/messaging-receipts.service';

test('group create retry, direct add, removal, ownership and deletion obey current membership',async()=>messagingFixture(async({actors,request})=>{
  const body={clientGroupId:randomUUID(),title:'Friends',memberProfileIds:[actors[1].profileId]};
  const created=await request(0,'POST','/groups',body);assert.equal(created.status,201);
  let group=await created.json();const id=group.id;
  assert.equal(group.kind,'group');assert.equal(group.group.myRole,'owner');assert.equal(group.group.memberCount,2);
  assert.equal('peer' in group,false);
  assert.equal((await (await request(0,'POST','/groups',body)).json()).id,id);
  assert.equal((await request(0,'POST','/groups',{...body,title:'Changed'})).status,409);
  assert.equal((await request(1,'POST',`/conversations/${id}/members`,{profileIds:[actors[2].profileId]})).status,403);
  group=await (await request(0,'POST',`/conversations/${id}/members`,{profileIds:[actors[2].profileId]})).json();
  assert.equal(group.group.memberCount,3);
  assert.equal((await request(2,'GET',`/conversations/${id}`)).status,200);
  assert.equal((await request(0,'POST',`/conversations/${id}/leave`,{})).status,403);
  group=await (await request(0,'DELETE',`/conversations/${id}/members/${actors[1].profileId}`)).json();
  assert.equal(group.group.memberCount,2);
  assert.equal((await request(1,'GET',`/conversations/${id}/messages`)).status,404);
  assert.equal((await request(1,'GET',`/conversations/${id}/members`)).status,404);
  assert.equal((await request(0,'POST',`/conversations/${id}/ownership`,{profileId:actors[2].profileId,expectedVersion:0})).status,409);
  group=await (await request(0,'POST',`/conversations/${id}/ownership`,{profileId:actors[2].profileId,expectedVersion:group.group.version})).json();
  assert.equal(group.group.myRole,'member');
  assert.equal((await request(0,'POST',`/conversations/${id}/leave`,{})).status,201);
  assert.equal((await request(0,'POST','/groups',body)).status,404,'retry cannot expose a revoked group');
  group=await (await request(2,'GET',`/conversations/${id}`)).json();assert.equal(group.group.memberCount,1);
  assert.equal((await request(2,'POST',`/conversations/${id}/leave`,{})).status,403);
  assert.equal((await request(2,'DELETE',`/conversations/${id}/group`,{expectedVersion:group.group.version})).status,200);
  assert.equal((await request(2,'GET',`/conversations/${id}`)).status,404);
}));

test('new members see old history without unread backlog and read receipts remain individual',async()=>messagingFixture(async({actors,request,app,pool})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'History',memberProfileIds:[actors[1].profileId]})).json();
  const base=`/conversations/${group.id}`;
  const attempt={clientMessageId:randomUUID(),text:'Old group needle'};
  const sent=await(await request(0,'POST',base+'/messages',attempt)).json();
  assert.equal(sent.author.userName,'Context0');assert.equal(sent.readCount,0);assert.equal(sent.deliveredAt,null);
  assert.equal((await(await request(0,'POST',base+'/messages',attempt)).json()).id,sent.id);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_receipts WHERE message_id=$1',[sent.id])).rows[0].n,1);
  await request(0,'POST',base+'/members',{profileIds:[actors[2].profileId]});
  const joined=await(await request(2,'GET',base)).json();assert.equal(joined.unreadCount,0);
  const history=await(await request(2,'GET',base+'/messages')).json();assert.equal(history.items.length,1);
  assert.equal((await(await request(2,'GET',`/search?q=needle&conversationId=${group.id}`)).json()).items[0].conversation.group.title,'History');
  const receipts=app.get(MessagingReceiptsService);
  await receipts.receive(actors[2].id,[sent.id],true);await receipts.receive(actors[2].id,[sent.id],true);
  assert.equal((await(await request(0,'GET',base+'/messages')).json()).items[0].readCount,1);
  let readers=await(await request(0,'GET',base+`/messages/${sent.id}/readers`)).json();assert.deepEqual(readers.items.map((row:{profileId:number})=>row.profileId),[actors[2].profileId]);
  await request(2,'POST',base+'/leave',{});
  readers=await(await request(0,'GET',base+`/messages/${sent.id}/readers`)).json();assert.equal(readers.items.length,1,'past reading remains a historical fact');
  await assert.rejects(receipts.receive(actors[2].id,[sent.id],true),{status:404});
  assert.equal((await request(2,'GET',base+`/messages/${sent.id}/readers`)).status,404);
  await request(0,'POST',base+'/members',{profileIds:[actors[2].profileId]});
  assert.equal((await(await request(2,'GET',base)).json()).unreadCount,0);
}));

test('only group owner moderates other authors and pins while personal preferences remain available',async()=>messagingFixture(async({actors,request})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Moderation',memberProfileIds:[actors[1].profileId]})).json();
  const base=`/conversations/${group.id}`;
  const sent=await(await request(1,'POST',base+'/messages',{clientMessageId:randomUUID(),text:'Member text'})).json();
  assert.equal((await request(1,'PUT',base+`/messages/${sent.id}/pin`,{})).status,403);
  assert.equal((await request(0,'PUT',base+`/messages/${sent.id}/pin`,{})).status,200);
  assert.equal((await request(0,'PATCH',base+`/messages/${sent.id}`,{text:'Owner cannot rewrite',expectedVersion:0})).status,404);
  const deleted=await request(0,'DELETE',base+`/messages/${sent.id}`,{scope:'everyone'});assert.equal(deleted.status,200);
  const tombstone=await deleted.json();assert.equal(tombstone.text,null);assert.ok(tombstone.deletedAt);assert.deepEqual(tombstone.attachments,[]);
  assert.equal((await request(1,'PATCH',base+'/preferences',{mute:'forever'})).status,200);
  assert.equal((await request(1,'PATCH',base+'/preferences',{hidden:true})).status,200);
  assert.equal((await(await request(1,'GET','/conversations')).json()).items.some((item:{id:string})=>item.id===group.id),false);
}));

test('private group files and photo are available to newcomers and revoked after removal',async()=>messagingFixture(async({actors,request,app,conversationId})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Media',memberProfileIds:[actors[1].profileId]})).json();
  const bytes=await sharp({create:{width:8,height:8,channels:3,background:'blue'}}).png().toBuffer();
  const upload=async()=>{
    const id=randomUUID();assert.equal((await request(0,'POST',`/conversations/${group.id}/uploads`,{id,name:'group.png',size:bytes.length})).status,200);
    const response=await fetch(`${await app.getUrl()}/api/v1/messaging/uploads/${id}`,{method:'PUT',headers:{Cookie:actors[0].cookie,Origin:'http://localhost:3000','X-Expected-Viewer':actors[0].id,'X-CSRF-Protection':'1','Content-Type':'application/octet-stream'},body:bytes});
    assert.equal(response.status,200);return id;
  };
  const media=await upload();
  const sent=await(await request(0,'POST',`/conversations/${group.id}/messages`,{clientMessageId:randomUUID(),text:'',attachmentIds:[media]})).json();
  let current=await(await request(0,'PATCH',`/conversations/${group.id}/group`,{expectedVersion:0,avatarUploadId:await upload()})).json();
  await request(0,'POST',`/conversations/${group.id}/members`,{profileIds:[actors[2].profileId]});
  const file=`/conversations/${group.id}/messages/${sent.id}/attachments/${sent.attachments[0].id}`;
  assert.equal((await request(2,'GET',file+'?viewer='+actors[2].id)).status,200);
  assert.equal((await request(2,'GET',`/conversations/${group.id}/avatar`)).headers.get('content-type'),'image/webp');
  const forwarded=await(await request(0,'POST',`/conversations/${conversationId}/forward`,{messageId:sent.id,clientMessageId:randomUUID()})).json();assert.equal(forwarded.attachments.length,1);
  await request(0,'DELETE',`/conversations/${group.id}/members/${actors[2].profileId}`);
  assert.equal((await request(2,'GET',file+'?viewer='+actors[2].id)).status,404);
  assert.equal((await request(2,'GET',`/conversations/${group.id}/avatar`)).status,404);
  current=await(await request(0,'GET',`/conversations/${group.id}`)).json();
  await request(0,'DELETE',`/conversations/${group.id}/group`,{expectedVersion:current.group.version});
  assert.equal((await request(0,'GET',`/conversations/${conversationId}/messages/${forwarded.id}/attachments/${forwarded.attachments[0].id}?viewer=${actors[0].id}`)).status,200,'saved forward survives source group deletion');
}));

test('group cap is serialized and candidate search exposes only public available profiles',async()=>messagingFixture(async({actors,request,pool})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Capacity',memberProfileIds:[actors[1].profileId]})).json();
  await pool.query(`WITH a AS (INSERT INTO accounts(email,email_verified_at) SELECT 'Capacity'||n||'@example.test',now() FROM generate_series(1,98) n RETURNING id,email),
    p AS (INSERT INTO profiles(account_id,user_name) SELECT id,split_part(email,'@',1) FROM a RETURNING account_id,public_id)
    INSERT INTO conversation_members(conversation_id,account_id) SELECT $1,account_id FROM p WHERE public_id IN(SELECT public_id FROM p ORDER BY public_id LIMIT 97)`,[group.id]);
  const extra=(await pool.query("SELECT public_id FROM profiles WHERE user_name LIKE 'Capacity%' ORDER BY public_id DESC LIMIT 1")).rows[0].public_id;
  const results=await Promise.all([actors[2].profileId,extra].map(profileId=>request(0,'POST',`/conversations/${group.id}/members`,{profileIds:[profileId]})));
  assert.deepEqual(results.map(result=>result.status).sort(),[201,409]);
  assert.equal((await(await request(0,'GET',`/conversations/${group.id}`)).json()).group.memberCount,100);
  const candidates=await(await request(0,'GET','/groups/candidates?q=Context')).json();
  assert.equal(candidates.items.length,2);assert.deepEqual(Object.keys(candidates.items[0]).sort(),['avatarUrl','profileId','userName']);
  assert.equal(candidates.items.some((item:{profileId:number})=>item.profileId===actors[0].profileId),false);
}));

test('competing ownership transfers cannot create two owners or strand a live group',async()=>messagingFixture(async({actors,request})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Transfer race',memberProfileIds:[actors[1].profileId,actors[2].profileId]})).json();
  const results=await Promise.all([actors[1].profileId,actors[2].profileId].map(profileId=>request(0,'POST',`/conversations/${group.id}/ownership`,{profileId,expectedVersion:0})));
  assert.deepEqual(results.map(result=>result.status).sort(),[201,403]);
  const members=await(await request(0,'GET',`/conversations/${group.id}/members`)).json();
  assert.equal(members.items.filter((member:{role:string})=>member.role==='owner').length,1);
}));


test('late group delivery still rejects hidden, deleted and revoked messages',async()=>messagingFixture(async({actors,request,app})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Buffered delivery',memberProfileIds:[actors[1].profileId,actors[2].profileId]})).json();
  const base=`/conversations/${group.id}`;
  const message=await(await request(0,'POST',base+'/messages',{clientMessageId:randomUUID(),text:'Hidden receipt'})).json();
  const receipts=app.get(MessagingReceiptsService);
  assert.equal((await request(1,'DELETE',base+`/messages/${message.id}`,{scope:'self'})).status,204);
  await assert.rejects(receipts.receive(actors[1].id,[message.id],false),{status:404});
  assert.equal((await request(0,'DELETE',base+`/members/${actors[2].profileId}`)).status,200);
  await assert.rejects(receipts.receive(actors[2].id,[message.id],false),{status:404});
  const deleted=await(await request(0,'POST',base+'/messages',{clientMessageId:randomUUID(),text:'Deleted receipt'})).json();
  assert.equal((await request(0,'DELETE',base+`/messages/${deleted.id}`,{scope:'everyone'})).status,200);
  await assert.rejects(receipts.receive(actors[1].id,[deleted.id],false),{status:404});
}));
