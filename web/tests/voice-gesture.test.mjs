import assert from 'node:assert/strict';
import {test} from 'node:test';
import {moveVoiceGesture,endVoiceGesture} from '../src/features/messaging/model/voiceGesture.ts';
const start=(rtl=false)=>({id:1,x:200,y:200,started:0,locked:false,rtl});
test('hold release sends; quick click locks; pending permission release cannot start a hidden recording',()=>{
  assert.equal(endVoiceGesture(start(),500,false),'send');
  assert.equal(endVoiceGesture(start(),100,false),'locked');
  assert.equal(endVoiceGesture(start(),500,true),'cancel');
});
test('inline cancellation mirrors in RTL and upward lock survives release',()=>{
  assert.equal(moveVoiceGesture(start(),100,200),'cancel');
  assert.equal(moveVoiceGesture(start(true),300,200),'cancel');
  const gesture=start();assert.equal(moveVoiceGesture(gesture,200,130),'lock');
  assert.equal(moveVoiceGesture(gesture,100,200),null);assert.equal(endVoiceGesture(gesture,1000,false),'locked');
});
test('pointer cancellation invalidates locked recording and pending microphone intent',()=>{
  const gesture=start();moveVoiceGesture(gesture,200,130);
  assert.equal(gesture.locked,true);
  assert.equal(endVoiceGesture(gesture,500,false,'cancel'),'cancel');
  assert.equal(endVoiceGesture(gesture,500,true,'cancel'),'cancel');
  assert.equal(endVoiceGesture(gesture,500,false),'locked');
});
