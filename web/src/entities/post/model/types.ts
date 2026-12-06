export type PostMedia = { id: string; type: 'image'; src: string; alt?: string };

export type Post = {
  id: string;
  authorId: string;
  createdAt: string; // ISO date string
  text: string;
  media: PostMedia[];
};

export type PostViewerPost = {
  commentsCount?: number;
  id: string;
  ownerId?: number;
  isFollowing?: boolean;
  createdAt: string;
  text: string;
  userName: string;
  avatarOwner?: string;
  media: Array<{ id: string; type: 'image'; src: string; alt?: string }>;
  likesCount?: number;
  likesAvatars?: string[];
  likesUserName?: string | null;
  isLiked?: boolean;
};

export type PostReaction = {
  likesCount: number;
  isLiked: boolean;
  likesAvatars: string[];
  likesUserName: string | null;
};

export type PostComment = {
  id: number;
  ownerId: number;
  userName: string;
  avatarOwner: string | null;
  text: string;
  createdAt: string;
};
export type PostCommentPage = {
  items: PostComment[];
  nextCursor: number | null;
  commentsCount: number;
};
export type CreatedComment = { comment: PostComment; commentsCount: number };
