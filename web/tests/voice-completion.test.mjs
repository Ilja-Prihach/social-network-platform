import assert from 'node:assert/strict';
import {test} from 'node:test';
import {completeVoiceOperation} from '../src/features/messaging/model/voiceCompletion.ts';
test('a late send or retry completion cannot clear the next recording',async()=>{
  for(const name of ['send','retry']) {
    const operation={current:0};let resolve;
    const changes=[];
    const old=completeVoiceOperation(operation,()=>new Promise(done=>{resolve=done;}),
      ()=>changes.push('old cancellation'),()=>changes.push('old settled'));
    operation.current++; // discard old preview, then start a new capture
    await completeVoiceOperation(operation,async()=>true,()=>changes.push('new ACK'),()=>changes.push('new settled'));
    resolve(true);await old;
    assert.deepEqual(changes,['new ACK','new settled'],name);
  }
});
test('discard while stop is pending prevents its subsequent message request',async()=>{
  const operation={current:0};let resolve,sends=0;
  const pending=completeVoiceOperation(operation,async(current)=>{
    await new Promise(done=>{resolve=done;});
    if(!current())return false;sends++;return true;
  },()=>assert.fail('stale ACK'),()=>assert.fail('stale completion'));
  operation.current++;resolve();await pending;assert.equal(sends,0);
});
