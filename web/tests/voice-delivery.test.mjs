import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceDelivery } from '../src/features/messaging/model/voiceDelivery.ts';
const draft=()=>({file:new File(['voice'],'voice.weba'),waveform:Array(64).fill(10),durationMs:1000});
test('direct voice retry preserves file, upload/message identity and reply after unknown send outcome',async()=>{
  let identities=0, uploads=0, sends=0; const attempts=[];
  const session=new VoiceDelivery({current:()=>true,identity:()=>String(++identities),discard:async()=>{},
    upload:async()=>{uploads++;},send:async(attempt)=>{attempts.push({...attempt});if(++sends===1)throw Error('Network');}},()=>{});
  assert.equal(await session.start(draft(),'reply'),false);
  assert.equal(session.state.phase,'error'); const original=session.attempt.file;
  assert.equal(await session.retry(),true);assert.equal(uploads,1);assert.equal(sends,2);
  assert.equal(attempts[0].uploadId,attempts[1].uploadId);assert.equal(attempts[0].messageId,attempts[1].messageId);
  assert.equal(attempts[1].replyToId,'reply');assert.equal(attempts[1].file,original);assert.equal(session.attempt,null);
});
test('cancelled upload and stale actor responses cannot dispatch a voice message',async()=>{
  let resolve,sends=0,current=true;
  const session=new VoiceDelivery({current:()=>current,identity:()=>crypto.randomUUID(),discard:async()=>{},
    upload:()=>new Promise(done=>{resolve=done;}),send:async()=>{sends++;}},()=>{});
  const pending=session.start(draft());session.cancel();resolve();
  assert.equal(await pending,false);assert.equal(sends,0);
  const next=session.start(draft());current=false;resolve();
  assert.equal(await next,false);assert.equal(sends,0);session.cancel(false);
});
