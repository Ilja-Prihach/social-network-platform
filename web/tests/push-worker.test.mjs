import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import vm from 'node:vm';
const source = await readFile(new URL('../public/push-sw.js', import.meta.url), 'utf8');
function fixture(resolve, resolveMe = async () => ({ok:true,json:async()=>({userId:'actor'})})) {
  const events = {}, shown = [], markers = new Map(), opened = [];
  const cache = { match: async key => markers.get(key), put: async key => markers.set(key, true), keys: async () => [...markers.keys()], delete: async key => markers.delete(key) };
  const self = { location: new URL('https://social.example.test'), addEventListener: (name, handler) => { events[name] = handler; },
    registration: { showNotification: async (title, options) => { shown.push({title,options}); }, getNotifications: async () => [] },
    clients: { matchAll: async () => [], openWindow: async url => opened.push(url), claim: async () => {} }, skipWaiting: async () => {} };
  vm.runInNewContext(source, { self, URL, Response, AbortSignal, Set, Promise, caches: { open: async () => cache }, fetch: async path => path === '/api/v1/auth/me' ? resolveMe() : resolve(path) });
  const emit = async (name, event) => { let task; events[name]({...event,waitUntil:promise=>{task=promise;}}); await task; };
  return {events,shown,opened,emit};
}
const details = () => ({title:'Private sender',body:'Private text',conversationId:randomUUID(),locale:'ru'});

test('push uses fresh authenticated details and a persistent opaque dedup marker', async () => {
  const f=fixture(async()=>({ok:true,json:async()=>details()})),id=randomUUID();
  const event={data:{json:()=>({version:1,deliveryId:id})}};
  await f.emit('push',event);await f.emit('push',event);
  assert.equal(f.shown.length,1);assert.equal(f.shown[0].title,'Private sender');
  assert.deepEqual(Object.keys(f.shown[0].options.data).sort(),['deliveryId','locale']);
  assert.equal(f.events.fetch,undefined,'worker never intercepts normal site traffic');
});
test('failed authorization or invalid payload cannot display private details',async()=>{
  const f=fixture(async()=>({ok:false}));
  await f.emit('push',{data:{json:()=>({version:1,deliveryId:randomUUID(),title:'Injected sender',url:'https://evil.test'})}});
  assert.equal(f.shown[0].title,'social.example.test');assert.equal(f.shown[0].options.body,'');
  await f.emit('push',{data:{json:()=>({version:1,deliveryId:'invalid',body:'Injected text'})}});
  assert.equal(f.shown[1].options.body,'');
});

test('clicks ignore payload URLs and navigate only to freshly authorized same-origin messenger',async()=>{
  const conversationId=randomUUID();
  const f=fixture(async()=>({ok:true,json:async()=>({...details(),conversationId})}));
  let closed=false;
  await f.emit('notificationclick',{notification:{data:{deliveryId:randomUUID(),url:'https://evil.test',locale:'../../evil'},close:()=>{closed=true;}}});
  assert.equal(closed,true);
  assert.equal(f.opened[0],`https://social.example.test/ru/messenger?conversationId=${conversationId}`);
  const denied=fixture(async()=>({ok:false}));
  await denied.emit('notificationclick',{notification:{data:{deliveryId:randomUUID(),url:'https://evil.test'},close:()=>{}}});
  assert.equal(denied.opened[0],'https://social.example.test/en/messenger');
});
test('account reset during resolve removes private display data',async()=>{
  let finish,started;
  const ready=new Promise(resolve=>{started=resolve;});
  const f=fixture(async()=>{started();return new Promise(resolve=>{finish=()=>resolve({ok:true,json:async()=>details()});});});
  const push=f.emit('push',{data:{json:()=>({version:1,deliveryId:randomUUID()})}});
  await ready;
  await f.emit('message',{source:{url:'https://social.example.test/ru/messenger'},data:{type:'push:session'}});
  finish();await push;
  assert.equal(f.shown[0].title,'social.example.test');assert.equal(f.shown[0].options.body,'');
});


test('delayed session check cannot let an old private resolve display after lifecycle message',async()=>{
  let finishDetails,finishSession,started,meCalls=0;
  const ready=new Promise(resolve=>{started=resolve;});
  const f=fixture(async()=>{started();return new Promise(resolve=>{finishDetails=()=>resolve({ok:true,json:async()=>details()});});},async()=>{
    if(++meCalls===1)return {ok:true,json:async()=>({userId:'old-actor'})};
    return new Promise(resolve=>{finishSession=()=>resolve({ok:true,json:async()=>({userId:'new-actor'})});});
  });
  const push=f.emit('push',{data:{json:()=>({version:1,deliveryId:randomUUID()})}});
  await ready;
  const reset=f.emit('message',{source:{url:'https://social.example.test/ru/messenger'},data:{type:'push:session'}});
  finishDetails();
  try {await push;assert.equal(f.shown[0].title,'social.example.test');assert.equal(f.shown[0].options.body,'');}
  finally {finishSession?.();await reset;}
});
