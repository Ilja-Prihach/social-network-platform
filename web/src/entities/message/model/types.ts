export interface Message {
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
export interface Conversation {
  id: string;
  peer: { profileId: number; userName: string; avatarUrl: string | null };
  lastMessage: {
    id: string;
    text: string | null;
    deletedAt: string | null;
    createdAt: string;
    isOwn: boolean;
  } | null;
  createdAt: string;
  unreadCount: number;
}
export interface MessagePage<T> {
  items: T[];
  nextCursor: string | null;
}
