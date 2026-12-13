'use client';
import { useEffect,useRef,useState } from 'react';
import { useMessagingAccess } from './useMessagingAccess';

export function useGroupAction(actor:string){
  const {request,current,client}=useMessagingAccess(actor);
  const [pending,setPending]=useState(false),[error,setError]=useState<unknown>(null);
  const busy=useRef(false),alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function run<T>(operation:()=>Promise<T>,complete?:(result:T)=>void){
    if(busy.current)return;busy.current=true;setPending(true);setError(null);
    try{
      const result=await request(operation);
      if(!alive.current||current()!==actor)return;
      complete?.(result);
      await client.invalidateQueries({queryKey:['messaging',actor]},{cancelRefetch:false});
    }catch(cause){if(alive.current&&current()===actor){setError(cause);void client.invalidateQueries({queryKey:['messaging',actor]});}}
    finally{busy.current=false;if(alive.current)setPending(false);}
  }
  return {pending,error,run};
}
