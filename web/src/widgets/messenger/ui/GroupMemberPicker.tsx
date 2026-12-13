'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { useGroupCandidates } from '@/features/messaging';
import { groupsContent,messagingContent,type PublicMember } from '@/entities/message';
import { Icon } from '@/shared/ui/Icon';
import { PeerAvatar } from './PeerAvatar';
import styles from './Group.module.scss';
export interface GroupContacts {
  items: PublicMember[];
  pending: boolean;
  hasMore: boolean;
  failed: boolean;
  loadMore: () => void;
  retry: () => void;
}
export function GroupMemberPicker({actor,selected,onChange,disabled=false,exclude=[],limit=99,contacts}:{actor:string;selected:PublicMember[];onChange:(items:PublicMember[])=>void;disabled?:boolean;exclude?:number[];limit?:number;contacts?:GroupContacts}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),[q,setQ]=useState('');
  const query=useGroupCandidates(actor,q);
  const fromContacts=q.trim().length<2&&!!contacts;
  const items=fromContacts?contacts.items.filter(member=>member.userName.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())):query.items;
  const pending=fromContacts?contacts.pending:query.isFetching;
  const failed=fromContacts?contacts.failed:query.isError;
  const more=fromContacts?contacts.hasMore:query.hasNextPage;
  const retry=()=>fromContacts?contacts.retry():void query.refetch();
  const loadMore=()=>fromContacts?contacts.loadMore():void query.fetchNextPage();
  return <div className={styles.picker}>
    <label className={styles.search_field}>
      <span className={styles.member_heading}>{text.members.value}<span className={styles.member_count}>{selected.length}/{limit}</span></span>
      <span className={styles.search_control}><span aria-hidden="true"><Icon iconId="search-outline" width="20" height="20"/></span><input type="search" value={q} maxLength={100} disabled={disabled} onChange={event=>setQ(event.target.value)} placeholder={text.find.value}/></span>
    </label>
    {!!selected.length&&<div className={styles.selected}>{selected.map(member=><button className={styles.selected_chip} type="button" key={member.profileId} disabled={disabled} aria-label={`${common.cancelAction.value}: ${member.userName}`} onClick={()=>onChange(selected.filter(item=>item.profileId!==member.profileId))}><span className={styles.chip_name}>{member.userName}</span><span aria-hidden="true">×</span></button>)}</div>}
    {fromContacts&&<p className={styles.picker_hint}>{text.contacts.value}</p>}
    {q.trim().length<2&&!contacts?<p>{text.hint.value}</p>:pending&&!items.length?<p role="status">{common.loading.value}</p>:failed?<div role="alert"><p>{text.failed.value}</p><button type="button" disabled={disabled} onClick={retry}>{common.retry.value}</button></div>:<>
      <div className={styles.people}>{items.filter(member=>!exclude.includes(member.profileId)).map(member=>{
        const checked=selected.some(item=>item.profileId===member.profileId);
        return <label className={styles.person} key={member.profileId}><PeerAvatar name={member.userName} src={member.avatarUrl}/><span className={styles.person_name}>{member.userName}</span><input type="checkbox" checked={checked} disabled={disabled||(!checked&&selected.length>=limit)} onChange={()=>onChange(checked?selected.filter(item=>item.profileId!==member.profileId):[...selected,member])}/><span className={styles.selection_indicator} aria-hidden="true"><Icon iconId="checkmark-outline" width="16" height="16"/></span></label>;
      })}</div>
      {!items.length&&<p>{text.none.value}</p>}
      {more&&<button type="button" disabled={disabled||pending} onClick={loadMore}>{common.more.value}</button>}
    </>}
  </div>;
}
