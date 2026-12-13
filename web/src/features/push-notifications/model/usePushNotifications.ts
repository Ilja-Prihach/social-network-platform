'use client';
import { useEffect,useRef,useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { bindPushDevice,getPushConfiguration,getPushDevice,getPushPreferences,removePushDevice,savePushPreferences,type PushConfiguration,type PushDevice,type PushPreferences } from '@/entities/push-notification';
import { isApiError } from '@/shared/api/types';
import { enablePushDevice,endpointHash,existingPushWorker,pushSupported,registerPushWorker,syncPushSession } from './browserPush';
interface State {supported:boolean;permission:NotificationPermission|null;configuration:PushConfiguration;device:PushDevice;prefs:PushPreferences}
export function usePushNotifications(actor:string,locale:string){
  const client=useQueryClient(),alive=useRef(true),busy=useRef(false),[pending,setPending]=useState(false),[error,setError]=useState(false);
  const current=()=>client.getQueryData<{userId:string}|null>(['me'])?.userId;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function scoped<T>(operation:()=>Promise<T>){
    if(current()!==actor)throw new Error('Account changed');
    try{const result=await operation();if(current()!==actor)throw new Error('Account changed');return result;}
    catch(cause){if(isApiError<{error?:{code?:string}}>(cause)&&(cause.status===401||cause.data?.error?.code==='VIEWER_MISMATCH')){void client.resetQueries({queryKey:['me'],exact:true});}throw cause;}
  }
  const query=useQuery<State>({queryKey:['push',actor],retry:false,gcTime:0,staleTime:0,refetchOnWindowFocus:true,
    queryFn:()=>scoped(async()=>{
      const supported=pushSupported(),[configuration,prefs]=await Promise.all([getPushConfiguration(actor),getPushPreferences(actor)]);
      let device:PushDevice={id:null,enabled:false};
      if(supported){const registration=await existingPushWorker(),subscription=await registration?.pushManager.getSubscription();if(subscription)device=await getPushDevice(actor,await endpointHash(subscription.endpoint));}
      return {supported,permission:supported?Notification.permission:null,configuration,prefs,device};
    }),
  });
  async function run(operation:()=>Promise<void>){
    if(busy.current)return;busy.current=true;setPending(true);setError(false);
    try{await scoped(operation);}catch{if(alive.current&&current()===actor)setError(true);}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  const enable=()=>{
    const data=query.data;if(busy.current||!data?.supported||!data.configuration.available||!data.configuration.publicKey)return;
    // Permission request stays directly inside the trusted click, before any async registration.
    const permission=Notification.permission==='default'?Notification.requestPermission():Promise.resolve(Notification.permission);
    void run(async()=>{
      await enablePushDevice({actor,publicKey:data.configuration.publicKey!,locale,permission,current,register:registerPushWorker,bind:body=>scoped(()=>bindPushDevice(actor,body))});
      await syncPushSession();await query.refetch();
    });
  };
  const disable=()=>void run(async()=>{
    const id=query.data?.device.id;if(!id)return;
    await scoped(()=>removePushDevice(actor,id));
    const registration=await existingPushWorker();if(current()!==actor)return;
    const subscription=await registration?.pushManager.getSubscription();if(current()!==actor)return;
    await subscription?.unsubscribe();await syncPushSession();await query.refetch();
  });
  const preview=(value:boolean)=>void run(async()=>{
    if(!query.data)return;const prefs=await scoped(()=>savePushPreferences(actor,value,query.data!.prefs.version));
    client.setQueryData<State>(['push',actor],old=>old?{...old,prefs}:old);
  });
  return {query,pending,error,enable,disable,preview,permission:query.data?.supported?Notification.permission:null};
}
