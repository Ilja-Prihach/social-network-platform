export interface Message {
  id: string;
  conversationId: string;
  authorProfileId: number;
  clientMessageId: string;
  text: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  peer: { profileId: number; userName: string; avatarUrl: string | null };
  lastMessage: { id: string; text: string; createdAt: string; isOwn: boolean } | null;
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
