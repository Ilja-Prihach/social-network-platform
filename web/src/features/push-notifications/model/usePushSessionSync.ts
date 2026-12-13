'use client';
import { useEffect } from 'react';
import { syncPushSession } from './browserPush';
export function usePushSessionSync(actor:string|null|undefined){
  useEffect(()=>{if(actor!==undefined)void syncPushSession().catch(()=>undefined);},[actor]);
}
