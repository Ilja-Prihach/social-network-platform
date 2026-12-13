'use client';
import { useEffect,useRef,useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { addGroupMembers,deleteMessageGroup,leaveMessageGroup,removeGroupMember,transferGroupOwner,updateMessageGroup,uploadMessageFile,groupsContent,messagingContent,type Conversation,type PublicMember } from '@/entities/message';
import { useGroupAction,useGroupMembers,PresenceLabel } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import { GroupMemberPicker } from './GroupMemberPicker';
import { ConversationAvatar } from './ConversationAvatar';
import { PeerAvatar } from './PeerAvatar';
import styles from './Group.module.scss';
type Group=Extract<Conversation,{kind:'group'}>;
type Confirmation={kind:'remove'|'transfer';member:PublicMember}|{kind:'leave'|'delete'};
export function GroupDetails({actor,conversation,onClose,onLeft}:{actor:string;conversation:Group;onClose:()=>void;onLeft:()=>void}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),action=useGroupAction(actor),members=useGroupMembers(actor,conversation.id);
  const owner=conversation.group.myRole==='owner';
  const [name,setName]=useState({version:conversation.group.version,value:conversation.group.title});
  const title=name.version===conversation.group.version?name.value:conversation.group.title;
  const [selected,setSelected]=useState<PublicMember[]>([]),[confirm,setConfirm]=useState<Confirmation|null>(null);
  const photo=useRef<AbortController|null>(null);
  useEffect(()=>()=>{photo.current?.abort();},[]);
  const upload=(file:File)=>void action.run(async()=>{
    const abort=new AbortController();photo.current=abort;
    try {const ready=await uploadMessageFile(actor,conversation.id,crypto.randomUUID(),file,abort.signal,()=>{});return await updateMessageGroup(actor,conversation.id,{expectedVersion:conversation.group.version,avatarUploadId:ready.id});}
    finally {if(photo.current===abort)photo.current=null;}
  });
  const execute=()=>{
    if(!confirm)return;
    if(confirm.kind==='remove')void action.run(()=>removeGroupMember(actor,conversation.id,confirm.member.profileId),()=>setConfirm(null));
    else if(confirm.kind==='transfer')void action.run(()=>transferGroupOwner(actor,conversation.id,confirm.member.profileId,conversation.group.version),()=>setConfirm(null));
    else if(confirm.kind==='leave')void action.run(()=>leaveMessageGroup(actor,conversation.id),onLeft);
    else void action.run(()=>deleteMessageGroup(actor,conversation.id,conversation.group.version),onLeft);
  };
  const confirmText=confirm?.kind==='remove'?text.confirmRemove.value:confirm?.kind==='transfer'?text.confirmTransfer.value:confirm?.kind==='leave'?text.confirmLeave.value:text.confirmDelete.value;
  return <MessageDialog title={conversation.group.title} closeLabel={common.cancelAction.value} onClose={onClose} busy={action.pending}>
    <div className={styles.form}>
      <ConversationAvatar actor={actor} conversation={conversation}/>
      <p>{text.members.value}: {conversation.group.memberCount}/100</p>
      {!!action.error&&<p role="alert" className={styles.error}>{text.failed.value}</p>}
      {confirm&&<div className={styles.confirm}><p>{confirmText}</p>{'member' in confirm&&<strong>{confirm.member.userName}</strong>}<div className={styles.actions}><button type="button" className={confirm.kind==='transfer'?styles.primary:styles.danger} disabled={action.pending} onClick={execute}>{text.confirm.value}</button><button type="button" disabled={action.pending} onClick={()=>setConfirm(null)}>{common.cancelAction.value}</button></div></div>}
      {owner&&<>
        <form className={styles.form} onSubmit={event=>{event.preventDefault();void action.run(()=>updateMessageGroup(actor,conversation.id,{expectedVersion:conversation.group.version,title:title.trim()}));}}>
          <label>{text.title.value}<input value={title} maxLength={200} disabled={action.pending} onChange={event=>setName({version:conversation.group.version,value:event.target.value})}/></label>
          <button type="submit" disabled={action.pending||!title.trim()||Array.from(title.trim()).length>100||title===conversation.group.title}>{common.saveEdit.value}</button>
        </form>
        <div className={styles.actions}><label>{text.photo.value}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={action.pending} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)upload(file);}}/></label>
          {conversation.group.avatarUrl&&<button type="button" disabled={action.pending} onClick={()=>void action.run(()=>updateMessageGroup(actor,conversation.id,{expectedVersion:conversation.group.version,avatarUploadId:null}))}>{text.noPhoto.value}</button>}</div>
      </>}
      {members.isError?<div role="alert"><p>{text.failed.value}</p><button type="button" onClick={()=>void members.refetch()}>{common.retry.value}</button></div>:<div className={styles.people}>{members.items.map(member=><div className={styles.person} key={member.profileId}><PeerAvatar name={member.userName} src={member.avatarUrl}/><span>{member.userName}<PresenceLabel profileId={member.profileId}/>{member.role==='owner'?` · ${text.owner.value}`:''}</span>{owner&&member.role!=='owner'&&<div className={styles.actions}><button type="button" disabled={action.pending} onClick={()=>setConfirm({kind:'transfer',member})}>{text.transfer.value}</button><button type="button" className={styles.danger} disabled={action.pending} onClick={()=>setConfirm({kind:'remove',member})}>{text.remove.value}</button></div>}</div>)}</div>}
      {members.isLoading&&<p role="status">{common.loading.value}</p>}
      {members.hasNextPage&&<button type="button" disabled={members.isFetching} onClick={()=>void members.fetchNextPage()}>{common.more.value}</button>}
      {owner&&conversation.group.memberCount<100&&<><GroupMemberPicker actor={actor} selected={selected} onChange={setSelected} disabled={action.pending} exclude={members.items.map(member=>member.profileId)} limit={100-conversation.group.memberCount}/><button type="button" className={styles.primary} disabled={action.pending||!selected.length} onClick={()=>void action.run(()=>addGroupMembers(actor,conversation.id,selected.map(member=>member.profileId)),()=>setSelected([]))}>{text.add.value}</button></>}
      {owner?<><p>{text.ownerLeave.value}</p><button type="button" className={styles.danger} disabled={action.pending} onClick={()=>setConfirm({kind:'delete'})}>{text.delete.value}</button></>:<button type="button" disabled={action.pending} onClick={()=>setConfirm({kind:'leave'})}>{text.leave.value}</button>}
    </div>
  </MessageDialog>;
}
