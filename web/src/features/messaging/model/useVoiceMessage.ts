'use client';
import { useEffect, useRef, useState } from 'react';
import { uploadMessageFile, removeMessageUpload, sendMessage } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { reconcileHistory } from './reconcileHistory';
import { VoiceDelivery, type VoiceDeliveryState } from './voiceDelivery';
import type { VoiceDraft } from './voiceRecording';
export function useVoiceMessage(actor: string, conversation: string, onSent: (replyToId?:string)=>void) {
  const {client,current,request}=useMessagingAccess(actor);
  const [state,setState]=useState<VoiceDeliveryState>({phase:'idle',progress:0,error:null});
  const delivery=useRef<VoiceDelivery|null>(null), callback=useRef(onSent);
  useEffect(()=>{callback.current=onSent;},[onSent]);
  useEffect(()=>{
    const session=new VoiceDelivery({
      current:()=>current()===actor, identity:()=>crypto.randomUUID(),
      upload:(attempt,signal,progress)=>request(()=>uploadMessageFile(actor,conversation,attempt.uploadId,attempt.file,signal,progress,attempt.waveform)),
      send:(attempt)=>request(()=>sendMessage(actor,conversation,{id:attempt.messageId,text:'',replyToId:attempt.replyToId,attachmentIds:[attempt.uploadId]})),
      discard:(id)=>removeMessageUpload(actor,id),
    },setState);
    delivery.current=session;
    return()=>{session.cancel(false); if(delivery.current===session)delivery.current=null;};
  },[actor,conversation,current,request]);
  const sent=async (session:VoiceDelivery, result:Promise<boolean>, replyToId?:string)=>{
    if(!await result || current()!==actor || delivery.current!==session)return false;
    callback.current(replyToId);
    // ACK completes the local attempt; a slow history refresh must not retain this preview.
    void reconcileHistory(client,['messaging',actor,'history',conversation],()=>current()===actor).catch(()=>{});
    void client.invalidateQueries({queryKey:['messaging',actor,'list']}).catch(()=>{});
    void client.invalidateQueries({queryKey:['messaging',actor,'detail',conversation],exact:true}).catch(()=>{});
    return true;
  };
  return {...state,
    hasAttempt:state.phase!=='idle',
    send:(draft:VoiceDraft,replyToId?:string)=>{
      const session=delivery.current;
      return session?sent(session,session.start(draft,replyToId),replyToId):Promise.resolve(false);
    },
    retry:()=>{
      const session=delivery.current, reply=session?.attempt?.replyToId;
      return session?sent(session,session.retry(),reply):Promise.resolve(false);
    },
    cancel:()=>delivery.current?.cancel()??true,
  };
}
