'use client';
import { conversationName,type Conversation } from '@/entities/message';
import { useGroupAvatar } from '@/features/messaging';
import { PeerAvatar } from './PeerAvatar';
export function ConversationAvatar({actor,conversation}:{actor:string;conversation:Conversation}){
  const image=useGroupAvatar(actor,conversation.id,conversation.kind==='group'?conversation.group.version:0,conversation.kind==='group'&&!!conversation.group.avatarUrl);
  return <PeerAvatar name={conversationName(conversation)} src={conversation.kind==='direct'?conversation.peer.avatarUrl:image} />;
}
