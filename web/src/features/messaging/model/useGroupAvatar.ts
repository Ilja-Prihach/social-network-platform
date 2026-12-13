'use client';
import { useEffect,useState } from 'react';
import { getGroupAvatar } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { beginPreviewImage,visiblePreviewImage,type PreviewImageState } from './previewImageResource';
export function useGroupAvatar(actor:string,id:string,version:number,enabled:boolean){
  const {request,current}=useMessagingAccess(actor),[image,setImage]=useState<PreviewImageState|null>(null);
  const path=enabled?`${id}:${version}`:null;
  useEffect(()=>{
    if(!path)return;
    return beginPreviewImage(actor,path,signal=>request(()=>getGroupAvatar(actor,id,signal)),()=>current()===actor,
      (value,token)=>setImage(previous=>value??(previous?.token===token?null:previous)));
  },[actor,id,path,request,current]);
  return visiblePreviewImage(image,actor,path);
}
