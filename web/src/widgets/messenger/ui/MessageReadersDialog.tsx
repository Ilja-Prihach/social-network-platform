'use client';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary,useLocale } from 'next-intlayer';
import { groupsContent,messagingContent } from '@/entities/message';
import { useMessageReaders } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import { PeerAvatar } from './PeerAvatar';
import styles from './Group.module.scss';
export function MessageReadersDialog({actor,id,message,onClose}:{actor:string;id:string;message:string;onClose:()=>void}){
  const text=useDictionary(groupsContent),common=useDictionary(messagingContent),{locale}=useLocale(),query=useMessageReaders(actor,id,message);
  return <MessageDialog title={text.read.value} closeLabel={common.cancelAction.value} onClose={onClose}>
    <div className={styles.form}>{query.isLoading?<p role="status">{common.loading.value}</p>:query.isError?<div role="alert"><p>{text.failed.value}</p><button type="button" onClick={()=>void query.refetch()}>{common.retry.value}</button></div>:<div className={styles.people}>{query.items.map(member=><Link className={styles.person} key={member.profileId} href={getLocalizedUrl(`/profile/${member.profileId}`,locale)}><PeerAvatar name={member.userName} src={member.avatarUrl}/><span>{member.userName}</span></Link>)}{!query.items.length&&<p>{text.none.value}</p>}</div>}
    {query.hasNextPage&&<button type="button" disabled={query.isFetching} onClick={()=>void query.fetchNextPage()}>{common.more.value}</button>}</div>
  </MessageDialog>;
}
