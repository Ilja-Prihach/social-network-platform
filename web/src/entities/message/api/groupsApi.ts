import { baseApi } from '@/shared/api/baseApi';
import { readPreviewImage } from '../model/previewImageResponse';
import type { Conversation,GroupMember,PublicMember,MessagePage } from '../model/types';
const root='/api/v1/messaging';
const headers=(actor:string)=>({'X-Expected-Viewer':actor,'X-CSRF-Protection':'1'});
export const createMessageGroup=(actor:string,body:{clientGroupId:string;title:string;memberProfileIds:number[]})=>baseApi<Conversation>(`${root}/groups`,{method:'POST',headers:headers(actor),body});
export const updateMessageGroup=(actor:string,id:string,body:{expectedVersion:number;title?:string;avatarUploadId?:string|null})=>baseApi<Conversation>(`${root}/conversations/${id}/group`,{method:'PATCH',headers:headers(actor),body});
export const addGroupMembers=(actor:string,id:string,profileIds:number[])=>baseApi<Conversation>(`${root}/conversations/${id}/members`,{method:'POST',headers:headers(actor),body:{profileIds}});
export const removeGroupMember=(actor:string,id:string,profileId:number)=>baseApi<Conversation>(`${root}/conversations/${id}/members/${profileId}`,{method:'DELETE',headers:headers(actor)});
export const transferGroupOwner=(actor:string,id:string,profileId:number,expectedVersion:number)=>baseApi<Conversation>(`${root}/conversations/${id}/ownership`,{method:'POST',headers:headers(actor),body:{profileId,expectedVersion}});
export const leaveMessageGroup=(actor:string,id:string)=>baseApi<{ok:true}>(`${root}/conversations/${id}/leave`,{method:'POST',headers:headers(actor),body:{}});
export const deleteMessageGroup=(actor:string,id:string,expectedVersion:number)=>baseApi<{ok:true}>(`${root}/conversations/${id}/group`,{method:'DELETE',headers:headers(actor),body:{expectedVersion}});
export const getGroupMembers=(actor:string,id:string,cursor:string|null,signal?:AbortSignal)=>baseApi<MessagePage<GroupMember>>(`${root}/conversations/${id}/members${cursor?'?cursor='+encodeURIComponent(cursor):''}`,{headers:headers(actor),signal});
export const getGroupCandidates=(actor:string,q:string,cursor:string|null,signal?:AbortSignal)=>baseApi<MessagePage<PublicMember>>(`${root}/groups/candidates?${new URLSearchParams({q,...(cursor?{cursor}:{})})}`,{headers:headers(actor),signal});
export const getMessageReaders=(actor:string,id:string,message:string,cursor:string|null,signal?:AbortSignal)=>baseApi<MessagePage<PublicMember>>(`${root}/conversations/${id}/messages/${message}/readers${cursor?'?cursor='+encodeURIComponent(cursor):''}`,{headers:headers(actor),signal});
export async function getGroupAvatar(actor:string,id:string,signal:AbortSignal){
  const response=await fetch(`${root}/conversations/${id}/avatar`,{headers:headers(actor),signal,cache:'no-store'});
  return readPreviewImage(response);
}
