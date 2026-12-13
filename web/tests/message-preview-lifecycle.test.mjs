import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { beginPreviewImage, visiblePreviewImage } from '../src/features/messaging/model/previewImageResource.ts';
import { readPreviewImage } from '../src/entities/message/model/previewImageResponse.ts';
import { forActor } from '../src/features/messaging/model/messageState.ts';

test('initial, changed account and cleared path cannot expose a preview image', () => {
  assert.equal(visiblePreviewImage(null,'A',undefined),null);
  const image={actor:'A',path:'/image',src:'blob:private',token:Symbol()};
  assert.equal(visiblePreviewImage(image,'B','/image'),null);
  assert.equal(visiblePreviewImage(image,'A',undefined),null);
  assert.equal(visiblePreviewImage(image,'A','/image'),'blob:private');
});

test('cleanup revokes once and a failed reload never resurrects the revoked Blob URL', async () => {
  let state=null, sequence=0;
  const revoked=[];
  const urls={createObjectURL:()=>`blob:${++sequence}`,revokeObjectURL:src=>revoked.push(src)};
  const publish=(value,token)=>{state=value??(state?.token===token?null:state);};
  const stop=beginPreviewImage('A','/image',async()=>new Blob(['image']),()=>true,publish,urls);
  await tick();
  assert.equal(visiblePreviewImage(state,'A','/image'),'blob:1');
  stop();
  assert.equal(state,null);
  assert.deepEqual(revoked,['blob:1']);
  const retry=beginPreviewImage('A','/image',async()=>{throw {status:429};},()=>true,publish,urls);
  await tick();
  assert.equal(visiblePreviewImage(state,'A','/image'),null);
  retry();
  assert.deepEqual(revoked,['blob:1']);
});

test('late downloads and old cleanup cannot overwrite or clear a newer image', async () => {
  let complete, signal, state=null;
  const pending=new Promise(resolve=>{complete=resolve;});
  const urls={createObjectURL:()=>{assert.fail('cancelled response cannot allocate a URL');},revokeObjectURL:()=>assert.fail()};
  const stop=beginPreviewImage('A','/old',value=>{signal=value;return pending;},()=>true,(value,token)=>{state=value??(state?.token===token?null:state);},urls);
  const newer={actor:'A',path:'/new',src:'blob:new',token:Symbol()};
  state=newer;
  stop();
  assert.equal(signal.aborted,true);
  complete(new Blob(['late']));
  await tick();
  assert.equal(state,newer);
});

test('binary VIEWER_MISMATCH preserves the payload that resets the old account cache', async () => {
  let resets=0;
  await assert.rejects(forActor('A',()=> 'A',()=>readPreviewImage(new Response(JSON.stringify({error:{code:'VIEWER_MISMATCH'}}),{status:409,headers:{'Content-Type':'application/json'}})),()=>{resets++;}), error=>error.status===409&&error.data.error.code==='VIEWER_MISMATCH');
  assert.equal(resets,1);
  await assert.rejects(readPreviewImage(new Response('unavailable',{status:503})),error=>error.status===503&&error.data===null);
});
