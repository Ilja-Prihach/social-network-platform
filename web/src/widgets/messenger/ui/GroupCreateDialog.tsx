'use client';
import { useId,useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { createMessageGroup,groupsContent,messagingContent,type PublicMember } from '@/entities/message';
import { useGroupAction } from '@/features/messaging';
import { Icon } from '@/shared/ui/Icon';
import { isApiError } from '@/shared/api/types';
import { MessageDialog } from './MessageDialog';
import { GroupMemberPicker,type GroupContacts } from './GroupMemberPicker';
import styles from './Group.module.scss';
type Attempt={clientGroupId:string;title:string;memberProfileIds:number[]};
export function GroupCreateDialog({actor,onClose,onCreated,contacts}:{actor:string;contacts:GroupContacts;onClose:()=>void;onCreated:(id:string)=>void}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),action=useGroupAction(actor);
  const memberHintId=useId();
  const [title,setTitle]=useState(''),[selected,setSelected]=useState<PublicMember[]>([]),[attempt,setAttempt]=useState<Attempt|null>(null);
  const submit=()=>{
    const body=attempt??{clientGroupId:crypto.randomUUID(),title:title.trim(),memberProfileIds:selected.map(item=>item.profileId)};
    setAttempt(body);
    void action.run(async()=>{
      try{return await createMessageGroup(actor,body);}catch(error){if(isApiError(error)&&[400,404,409].includes(error.status))setAttempt(null);throw error;}
    },conversation=>onCreated(conversation.id));
  };
  return <MessageDialog title={text.create.value} closeLabel={common.cancelAction.value} onClose={onClose} busy={action.pending} className={styles.create_dialog}>
    <form className={`${styles.form} ${styles.create_form}`} onSubmit={event=>{event.preventDefault();submit();}}>
      <div className={styles.identity}>
        <span className={styles.group_symbol} aria-hidden="true"><Icon iconId="person-add-outline" width="28" height="28"/></span>
        <label className={styles.title_field}>
          <span className={styles.field_caption}>{text.title.value}<span className={styles.character_count}>{Array.from(title.trim()).length}/100</span></span>
          <input value={title} maxLength={200} disabled={action.pending||!!attempt} onChange={event=>setTitle(event.target.value)} required autoComplete="off"/>
        </label>
      </div>
      <p className={styles.capacity}>{text.limit.value}</p>
      <div className={styles.member_section}>
        <GroupMemberPicker actor={actor} selected={selected} onChange={setSelected} disabled={action.pending||!!attempt} contacts={contacts}/>
      </div>
      <footer className={styles.create_footer}>
        {!!action.error&&<p className={styles.error} role="alert">{text.failed.value}</p>}
        {!selected.length&&<p className={styles.requirement} id={memberHintId} role="status">{text.requireMember.value}</p>}
        <div className={styles.footer_actions}>
          <button type="button" className={styles.cancel} disabled={action.pending} onClick={onClose}>{common.cancelAction.value}</button>
          <button aria-describedby={!selected.length?memberHintId:undefined} className={styles.primary} type="submit" disabled={action.pending||(!attempt&&(!title.trim()||Array.from(title.trim()).length>100||!selected.length))}>
            {action.pending?common.loading.value:attempt?common.retry.value:text.create.value}
            <span aria-hidden="true"><Icon iconId="arrow-forward-outline" width="18" height="18"/></span>
          </button>
        </div>
      </footer>
    </form>
  </MessageDialog>;
}
