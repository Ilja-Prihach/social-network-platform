'use client';
import { useEffect,useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getGroupMembers,getGroupCandidates,getMessageReaders,type MessagePage } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
function useGroupPage<T>(actor:string,key:(string|null)[],read:(cursor:string|null,signal:AbortSignal)=>Promise<MessagePage<T>>,enabled=true){
  const {request}=useMessagingAccess(actor),[token]=useState(()=>crypto.randomUUID());
  const query=useInfiniteQuery({queryKey:['messaging',actor,...key],enabled,
    queryFn:async({pageParam,signal})=>({...await request(()=>read(pageParam,signal)),token}),
    initialPageParam:null as string|null,getNextPageParam:page=>page.nextCursor,retry:false,gcTime:0,staleTime:0,refetchOnWindowFocus:false,refetchOnReconnect:false});
  return {...query,items:!query.isError&&enabled&&query.data?.pages.every(page=>page.token===token)?query.data.pages.flatMap(page=>page.items):[]};
}
export const useGroupMembers=(actor:string,id:string)=>useGroupPage(actor,['group-members',id],(cursor,signal)=>getGroupMembers(actor,id,cursor,signal));
export const useMessageReaders=(actor:string,id:string,message:string)=>useGroupPage(actor,['readers',id,message],(cursor,signal)=>getMessageReaders(actor,id,message,cursor,signal));
export function useGroupCandidates(actor:string,value:string){
  const q=value.trim(),[delayed,setDelayed]=useState('');
  useEffect(()=>{const timer=setTimeout(()=>setDelayed(q),300);return()=>clearTimeout(timer);},[q]);
  return useGroupPage(actor,['candidates',delayed],(cursor,signal)=>getGroupCandidates(actor,delayed,cursor,signal),q===delayed&&Array.from(q).length>=2&&Array.from(q).length<=100);
}
