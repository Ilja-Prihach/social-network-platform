export function pushSupported():boolean {
  return typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
export function applicationKey(value:string):Uint8Array<ArrayBuffer>{
  const raw=atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'='));
  return Uint8Array.from(raw,char=>char.charCodeAt(0));
}
export async function endpointHash(endpoint:string){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(new URL(endpoint).href)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function existingPushWorker(){
  if(!pushSupported())return null;
  const registration=await navigator.serviceWorker.getRegistration('/');
  return registration?.active&&new URL(registration.active.scriptURL).pathname==='/push-sw.js'?registration:null;
}
export async function registerPushWorker(){
  const old=await navigator.serviceWorker.getRegistration('/');
  if(old?.active&&new URL(old.active.scriptURL).pathname!=='/push-sw.js')throw new Error('Another worker controls this site');
  await navigator.serviceWorker.register('/push-sw.js',{scope:'/',updateViaCache:'none'});
  return navigator.serviceWorker.ready;
}
export async function syncPushSession(){
  const registration=await existingPushWorker();
  registration?.active?.postMessage({type:'push:session'});
}
interface EnableInput {
  actor:string;publicKey:string;locale:string;permission:Promise<NotificationPermission>;
  current:()=>string|undefined;register:()=>Promise<ServiceWorkerRegistration>;
  bind:(body:{endpoint:string;keys:{p256dh:string;auth:string};locale:string})=>Promise<unknown>;
}
export async function enablePushDevice(input:EnableInput){
  const check=()=>{if(input.current()!==input.actor)throw new Error('Account changed');};
  if(await input.permission!=='granted')throw new Error('Notification permission denied');
  check();const registration=await input.register();check();
  let subscription=await registration.pushManager.getSubscription();check();
  const key=applicationKey(input.publicKey),oldKey=subscription?.options.applicationServerKey;
  if(subscription&&(!oldKey||new Uint8Array(oldKey).join(',')!==key.join(','))){await subscription.unsubscribe();check();subscription=null;}
  subscription??=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});check();
  const json=subscription.toJSON();
  if(!json.endpoint||!json.keys?.p256dh||!json.keys.auth)throw new Error('Invalid browser subscription');
  await input.bind({endpoint:json.endpoint,keys:{p256dh:json.keys.p256dh,auth:json.keys.auth},locale:input.locale});check();
}
