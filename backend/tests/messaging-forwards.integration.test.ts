import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {messagingFixture} from './messaging-context.fixture';

test('forwarding verifies both conversations and preserves public original attribution',async()=>messagingFixture(async({actors,messages,request,conversationId,pool})=>{
 const source=await messages.append(actors[1].id,conversationId,randomUUID(),'Original private message');
 const target=await messages.getOrCreate(actors[0].id,actors[2].id),third=await messages.getOrCreate(actors[2].id,actors[1].id);
 const forward=(actor:number,conversation:string,id:string,attempt=randomUUID())=>request(actor,'POST',`/conversations/${conversation}/forward`,{messageId:id,clientMessageId:attempt});
 const attempt=randomUUID(),response=await forward(0,target.id,source.id,attempt);assert.equal(response.status,200);const copy=await response.json();
 assert.equal(copy.text,'Original private message');assert.equal(copy.forwardedFrom.userName,'Context1');assert.equal(copy.replyTo,null);assert.equal(copy.authorProfileId,actors[0].profileId);
 assert.equal('forwardSourceId' in copy,false);assert.equal('originalTextHash' in copy,false);
 const repeated=await forward(0,target.id,source.id,attempt);assert.equal(repeated.status,200);assert.equal((await repeated.json()).id,copy.id);
 assert.equal((await forward(2,third.id,source.id)).status,404);
 const chained=await forward(2,third.id,copy.id);assert.equal(chained.status,200);assert.equal((await chained.json()).forwardedFrom.userName,'Context1');
 assert.equal((await forward(0,third.id,source.id)).status,404);
 assert.equal((await forward(0,target.id,copy.id,attempt)).status,409);
 await messages.edit(actors[0].id,target.id,copy.id,'My own changed text',0);
 const history=await (await request(0,'GET',`/conversations/${target.id}/messages`)).json();assert.equal(history.items[0].forwardedFrom,null);
 await messages.remove(actors[0].id,conversationId,source.id,'self');assert.equal((await forward(0,target.id,source.id)).status,404);assert.equal((await forward(0,target.id,source.id,attempt)).status,200);
 await messages.remove(actors[1].id,conversationId,source.id,'everyone');assert.equal((await forward(1,third.id,source.id)).status,404);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1',[copy.id])).rows[0].n,1);
}));

test('unknown forward results are idempotent under concurrency and notification rollback',async()=>messagingFixture(async({actors,messages,request,conversationId,pool})=>{
 const source=await messages.append(actors[1].id,conversationId,randomUUID(),'Once');const target=await messages.getOrCreate(actors[0].id,actors[2].id),attempt=randomUUID();
 const forward=(id:string)=>request(0,'POST',`/conversations/${target.id}/forward`,{messageId:source.id,clientMessageId:id});
 const responses=await Promise.all([forward(attempt),forward(attempt)]);assert.deepEqual(responses.map(r=>r.status),[200,200]);const bodies=await Promise.all(responses.map(r=>r.json()));assert.equal(bodies[0].id,bodies[1].id);
 const failed=randomUUID();await pool.query("CREATE FUNCTION reject_forward_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$; CREATE TRIGGER reject_forward BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION reject_forward_notice()");
 try{assert.equal((await forward(failed)).status,500);}finally{await pool.query('DROP TRIGGER reject_forward ON notifications; DROP FUNCTION reject_forward_notice()');}
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM messages WHERE author_id=$1 AND client_message_id=$2',[actors[0].id,failed])).rows[0].n,0);
 assert.equal((await forward(failed)).status,200);
 assert.equal((await request(0,'POST',`/conversations/${target.id}/forward`,{messageId:source.id,clientMessageId:randomUUID(),text:'Spoof'})).status,400);
}));
