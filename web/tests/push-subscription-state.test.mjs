import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applicationKey,enablePushDevice } from '../src/features/push-notifications/model/browserPush.ts';
const publicKey=Buffer.from([4,1,2,3]).toString('base64url');
function fixture(){
  const calls=[];
  const subscription={options:{applicationServerKey:applicationKey(publicKey).buffer},unsubscribe:async()=>{calls.push('unsubscribe');return true;},toJSON:()=>({endpoint:'https://fcm.googleapis.com/id',keys:{p256dh:'browser-public',auth:'browser-auth'}})};
  const registration={pushManager:{getSubscription:async()=>subscription,subscribe:async()=>{calls.push('subscribe');return subscription;}}};
  return {calls,registration,input:{actor:'A',publicKey,locale:'ru',permission:Promise.resolve('granted'),current:()=> 'A',register:async()=>registration,bind:async()=>{calls.push('bind');}}};
}
test('enable reuses matching subscription only after explicit permission',async()=>{
  const f=fixture();await enablePushDevice(f.input);assert.deepEqual(f.calls,['bind']);
  const denied=fixture();denied.input.permission=Promise.resolve('denied');
  await assert.rejects(enablePushDevice(denied.input));assert.deepEqual(denied.calls,[]);
});
test('late permission and registration after account swap cannot bind the former actor',async()=>{
  const f=fixture();f.input.current=()=> 'B';await assert.rejects(enablePushDevice(f.input));assert.deepEqual(f.calls,[]);
  const later=fixture();let actor='A';later.input.current=()=>actor;
  later.input.register=async()=>{actor='B';return later.registration;};
  await assert.rejects(enablePushDevice(later.input));assert.deepEqual(later.calls,[]);
});
test('VAPID rotation unsubscribes old key and subscribes once before binding',async()=>{
  const f=fixture();const old={options:{applicationServerKey:new Uint8Array([9]).buffer},unsubscribe:async()=>{f.calls.push('unsubscribe');return true;}};
  f.registration.pushManager.getSubscription=async()=>old;
  await enablePushDevice(f.input);assert.deepEqual(f.calls,['unsubscribe','subscribe','bind']);
});
