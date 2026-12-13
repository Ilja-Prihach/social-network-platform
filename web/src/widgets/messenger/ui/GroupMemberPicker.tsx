'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { useGroupCandidates } from '@/features/messaging';
import { groupsContent,messagingContent,type PublicMember } from '@/entities/message';
import { PeerAvatar } from './PeerAvatar';
import styles from './Group.module.scss';
export function GroupMemberPicker({actor,selected,onChange,disabled=false,exclude=[],limit=99}:{actor:string;selected:PublicMember[];onChange:(items:PublicMember[])=>void;disabled?:boolean;exclude?:number[];limit?:number}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),[q,setQ]=useState('');
  const query=useGroupCandidates(actor,q);
  return <div className={styles.picker}>
    <label>{text.members.value}<input type="search" value={q} maxLength={100} disabled={disabled} onChange={event=>setQ(event.target.value)} placeholder={text.find.value}/></label>
    <div className={styles.selected}>{selected.map(member=><button type="button" key={member.profileId} disabled={disabled} onClick={()=>onChange(selected.filter(item=>item.profileId!==member.profileId))}>{member.userName} ×</button>)}</div>
    {q.trim().length<2?<p>{text.hint.value}</p>:query.isFetching&&!query.items.length?<p role="status">{common.loading.value}</p>:query.isError?<div role="alert"><p>{text.failed.value}</p><button type="button" onClick={()=>void query.refetch()}>{common.retry.value}</button></div>:<>
      <div className={styles.people}>{query.items.filter(member=>!exclude.includes(member.profileId)).map(member=>{
        const checked=selected.some(item=>item.profileId===member.profileId);
        return <label className={styles.person} key={member.profileId}><input type="checkbox" checked={checked} disabled={disabled||(!checked&&selected.length>=limit)} onChange={()=>onChange(checked?selected.filter(item=>item.profileId!==member.profileId):[...selected,member])}/><PeerAvatar name={member.userName} src={member.avatarUrl}/><span>{member.userName}</span></label>;
      })}</div>
      {!query.items.length&&<p>{text.none.value}</p>}
      {query.hasNextPage&&<button type="button" disabled={disabled||query.isFetching} onClick={()=>void query.fetchNextPage()}>{common.more.value}</button>}
    </>}
  </div>;
}
