'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { createMessageGroup,groupsContent,messagingContent,type PublicMember } from '@/entities/message';
import { useGroupAction } from '@/features/messaging';
import { isApiError } from '@/shared/api/types';
import { MessageDialog } from './MessageDialog';
import { GroupMemberPicker } from './GroupMemberPicker';
import styles from './Group.module.scss';
type Attempt={clientGroupId:string;title:string;memberProfileIds:number[]};
export function GroupCreateDialog({actor,onClose,onCreated}:{actor:string;onClose:()=>void;onCreated:(id:string)=>void}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),action=useGroupAction(actor);
  const [title,setTitle]=useState(''),[selected,setSelected]=useState<PublicMember[]>([]),[attempt,setAttempt]=useState<Attempt|null>(null);
  const submit=()=>{
    const body=attempt??{clientGroupId:crypto.randomUUID(),title:title.trim(),memberProfileIds:selected.map(item=>item.profileId)};
    setAttempt(body);
    void action.run(async()=>{
      try{return await createMessageGroup(actor,body);}catch(error){if(isApiError(error)&&[400,404,409].includes(error.status))setAttempt(null);throw error;}
    },conversation=>onCreated(conversation.id));
  };
  return <MessageDialog title={text.create.value} closeLabel={common.cancelAction.value} onClose={onClose} busy={action.pending}>
    <form className={styles.form} onSubmit={event=>{event.preventDefault();submit();}}>
      <label>{text.title.value}<input value={title} maxLength={200} disabled={action.pending||!!attempt} onChange={event=>setTitle(event.target.value)} required/></label>
      <p>{text.limit.value}</p>
      <GroupMemberPicker actor={actor} selected={selected} onChange={setSelected} disabled={action.pending||!!attempt}/>
      {!!action.error&&<p className={styles.error} role="alert">{text.failed.value}</p>}
      <button className={styles.primary} type="submit" disabled={action.pending||(!attempt&&(!title.trim()||Array.from(title.trim()).length>100||!selected.length))}>{action.pending?common.loading.value:attempt?common.retry.value:text.create.value}</button>
    </form>
  </MessageDialog>;
}
