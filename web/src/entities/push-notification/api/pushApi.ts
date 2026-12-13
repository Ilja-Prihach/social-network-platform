import { baseApi } from '@/shared/api/baseApi';
export interface PushConfiguration {available:boolean;publicKey:string|null}
export interface PushPreferences {showPreview:boolean;version:number}
export interface PushDevice {id:string|null;enabled:boolean}
const root='/api/v1/push';
const headers=(actor:string)=>({'X-Expected-Viewer':actor,'X-CSRF-Protection':'1'});
export const getPushConfiguration=(actor:string)=>baseApi<PushConfiguration>(`${root}/configuration`,{headers:headers(actor)});
export const getPushPreferences=(actor:string)=>baseApi<PushPreferences>(`${root}/preferences`,{headers:headers(actor)});
export const savePushPreferences=(actor:string,showPreview:boolean,expectedVersion:number)=>baseApi<PushPreferences>(`${root}/preferences`,{method:'PUT',headers:headers(actor),body:{showPreview,expectedVersion}});
export const getPushDevice=(actor:string,hash:string)=>baseApi<PushDevice>(`${root}/subscription?endpointHash=${hash}`,{headers:headers(actor)});
export const bindPushDevice=(actor:string,body:{endpoint:string;keys:{p256dh:string;auth:string};locale:string})=>baseApi<PushDevice>(`${root}/subscription`,{method:'PUT',headers:headers(actor),body});
export const removePushDevice=(actor:string,id:string)=>baseApi<void>(`${root}/subscription/${id}`,{method:'DELETE',headers:headers(actor)});
