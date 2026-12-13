export interface MessageReactions {
  reactions: { emoji: string; count: number }[];
  myReaction: string | null;
}
export interface MessageQuote {
  attachmentKind: MessageAttachment['kind'] | null;
  id: string;
  author: { profileId: number; userName: string } | null;
  text: string | null;
  state: 'available' | 'deleted' | 'unavailable';
}
export interface MessageContextPage {
  anchorId: string;
  items: Message[];
  olderCursor: string | null;
  newerCursor: string | null;
}
export interface MessageReactorsPage {
  items: { profileId: number; userName: string; avatarUrl: string | null; emoji: string }[];
  nextCursor: string | null;
}
export interface MessageAttachment {
 id:string;filename:string;kind:'image'|'video'|'file'|'voice';mimeType:string;size:number;width:number|null;height:number|null;durationMs:number|null;waveform:number[]|null;
}
export interface Message extends MessageReactions {
  author: PublicMember;
  readCount: number;
  myReadAt:string|null;
  attachments:MessageAttachment[];
  isPinned: boolean;
  replyTo: MessageQuote | null;
  forwardedFrom: { profileId: number; userName: string } | null;
  id: string;
  conversationId: string;
  authorProfileId: number;
  clientMessageId: string;
  text: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  version: number;
  createdAt: string;
  deliveredAt: string | null;
  readAt: string | null;
}
export interface ConversationSettings {
  hiddenAt: string | null;
  muteUntil: string | null;
  mutedForever: boolean;
  pinnedAt: string | null;
}
export interface PublicMember {profileId:number;userName:string;avatarUrl:string|null}
export interface GroupMember extends PublicMember {role:'owner'|'member'}
export type ConversationSummary = {kind:'direct';peer:PublicMember}|{kind:'group';group:{title:string;avatarUrl:string|null}};
interface ConversationBase {
  settings:ConversationSettings;
  id:string;
  lastMessage:{attachmentKind:MessageAttachment['kind']|null;id:string;text:string|null;deletedAt:string|null;createdAt:string;isOwn:boolean}|null;
  createdAt:string;
  unreadCount:number;
}
export type Conversation = ConversationBase & (
 {kind:'direct';peer:PublicMember} |
 {kind:'group';group:{title:string;avatarUrl:string|null;ownerProfileId:number;memberCount:number;myRole:'owner'|'member';version:number}}
);
export interface MessagePage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface SearchHit {
  author:PublicMember;
  messageId: string;
  conversationId: string;
  authorProfileId: number;
  conversation: ConversationSummary;
  text: string;
  createdAt: string;
}

export interface LinkPreview {
  version: number;
  url: string;
  title: string;
  imagePath: string | null;
}
