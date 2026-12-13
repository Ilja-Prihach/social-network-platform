import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { messagingFixture } from './messaging-context.fixture';
import { MessagingGroupsService } from '../src/modules/messaging/messaging-groups.service';
import { MessagingForwardService } from '../src/modules/messaging/messaging-forward.service';
import { MessagingMediaService } from '../src/modules/messaging/messaging-media.service';
import { MessagingEventsService } from '../src/modules/messaging/messaging-events.service';
import { AttachmentStorage } from '../src/modules/messaging/attachment-storage';

async function waiting(pool:Pool,count:number,needle:string) {
  for(let i=0;i<100;i++){
    const {rows}=await pool.query<{query:string}>("SELECT query FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND wait_event_type='Lock'");
    if(rows.length>=count&&rows.some(row=>row.query.includes(needle)))return;
    await pause(10);
  }
  assert.fail('Expected concurrent database operation to wait for the fixture lock');
}

test('rejoining a former pinned group never creates a fourth active pin or hides a chat',async()=>messagingFixture(async({actors,request})=>{
  const create=async(title:string)=>(await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title,memberProfileIds:[actors[1].profileId]})).json()).id;
  const former=await create('Former pin');
  await request(1,'PATCH',`/conversations/${former}/preferences`,{pinned:true});
  await request(1,'POST',`/conversations/${former}/leave`,{});
  for(let i=0;i<3;i++){
    const id=await create('Current pin '+i);
    assert.equal((await request(1,'PATCH',`/conversations/${id}/preferences`,{pinned:true})).status,200);
  }
  await request(0,'POST',`/conversations/${former}/members`,{profileIds:[actors[1].profileId]});
  const list=await(await request(1,'GET','/conversations')).json();
  assert.equal(list.items.filter((item:{settings:{pinnedAt:string|null}})=>item.settings.pinnedAt).length,3);
  assert.ok(list.items.some((item:{id:string})=>item.id===former),'rejoined unpinned group remains in the ordinary list');
  assert.equal((await(await request(1,'GET',`/conversations/${former}`)).json()).settings.pinnedAt,null);
}));

test('append and forward timestamps follow membership added during their root-lock wait',async()=>messagingFixture(async({app,pool,actors,request,messages,conversationId})=>{
  const original=await messages.append(actors[0].id,conversationId,randomUUID(),'Source');
  for(const kind of ['append','forward']){
    const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Join race '+kind,memberProfileIds:[actors[1].profileId]})).json();
    const lock=await pool.connect();let operation:Promise<{id:string}>|undefined;
    try{
      await lock.query('BEGIN');await lock.query('SELECT id FROM conversations WHERE id=$1 FOR UPDATE',[group.id]);
      operation=kind==='append'?messages.append(actors[0].id,group.id,randomUUID(),'New after join'):
        app.get(MessagingForwardService).forward(actors[0].id,group.id,original.id,randomUUID());
      await waiting(pool,1,'FOR SHARE OF c');
      await lock.query('INSERT INTO conversation_members(conversation_id,account_id,joined_at) VALUES($1,$2,clock_timestamp())',[group.id,actors[2].id]);
      await lock.query('COMMIT');
      const sent=await operation;
      const {rows:[ordering]}=await pool.query<{valid:boolean}>(`SELECT m.created_at>=cm.joined_at AS valid FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id WHERE m.id=$1 AND cm.account_id=$2`,[sent.id,actors[2].id]);
      assert.equal(ordering.valid,true,kind+' timestamp must follow joining');
      assert.equal((await(await request(2,'GET',`/conversations/${group.id}`)).json()).unreadCount,1);
    }finally{await lock.query('ROLLBACK');lock.release();if(operation)await Promise.allSettled([operation]);}
  }
}));

test('an in-flight media read is serialized before removal and later requests cannot reuse access',async()=>messagingFixture(async({app,pool,actors,request,messages})=>{
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Media race',memberProfileIds:[actors[1].profileId]})).json();
  const message=await messages.append(actors[0].id,group.id,randomUUID(),'Download');
  const upload=randomUUID(),bytes=Buffer.from('Private fixture');
  await pool.query(`INSERT INTO message_uploads(id,owner_id,conversation_id,filename,expected_size,ready,kind,mime_type,file_size,claimed_at)
    VALUES($1,$2,$3,'fixture.txt',$4,true,'file','text/plain',$4,clock_timestamp())`,[upload,actors[0].id,group.id,bytes.length]);
  await writeFile(app.get(AttachmentStorage).path(upload),bytes);
  const {rows:[attachment]}=await pool.query('INSERT INTO message_attachments(message_id,upload_id,position) VALUES($1,$2,0) RETURNING id',[message.id,upload]);
  const input={conversation:group.id,message:message.id,attachment:attachment.id};
  const media=app.get(MessagingMediaService),lock=await pool.connect();
  let reading:ReturnType<typeof media.read>|undefined,removing:Promise<void>|undefined;
  try{
    await lock.query('BEGIN');await lock.query('SELECT id FROM message_uploads WHERE id=$1 FOR UPDATE',[upload]);
    reading=media.read(actors[1].id,input);
    await waiting(pool,1,'FROM message_attachments');
    removing=app.get(MessagingGroupsService).remove(actors[0].id,group.id,actors[1].profileId);
    await waiting(pool,2,'FOR UPDATE OF c');
    await lock.query('COMMIT');
    const file=await reading;await file.file.close();reading=undefined;await removing;
    await assert.rejects(media.read(actors[1].id,input),{status:404});
  }finally{
    await lock.query('ROLLBACK');lock.release();
    if(reading){const result=await Promise.allSettled([reading]);if(result[0].status==='fulfilled')await result[0].value.file.close();}
    if(removing)await Promise.allSettled([removing]);
  }
}));

test('a sole owner receives one sync hint for each new append or forward, never for a retry',async()=>messagingFixture(async({app,actors,request,messages,conversationId})=>{
  const source=await messages.append(actors[0].id,conversationId,randomUUID(),'Original');
  const group=await(await request(0,'POST','/groups',{clientGroupId:randomUUID(),title:'Owner devices',memberProfileIds:[actors[1].profileId]})).json();
  await request(1,'POST',`/conversations/${group.id}/leave`,{});
  const hints:unknown[]=[],stop=app.get(MessagingEventsService).subscribe(actors[0].id,hint=>{if(hint.conversationId===group.id)hints.push(hint);});
  try{
    const attempt=randomUUID();await messages.append(actors[0].id,group.id,attempt,'Alone');await messages.append(actors[0].id,group.id,attempt,'Alone');
    assert.equal(hints.length,1);
    const forward=app.get(MessagingForwardService),copy=randomUUID();await forward.forward(actors[0].id,group.id,source.id,copy);await forward.forward(actors[0].id,group.id,source.id,copy);
    assert.equal(hints.length,2);
  }finally{stop();}
}));
