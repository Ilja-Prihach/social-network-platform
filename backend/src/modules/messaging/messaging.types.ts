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
  unreadCount: number;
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
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
export interface MessageCursor {
  scope: string;
  position: string;
  id: string;
  createdAt?: string;
}
