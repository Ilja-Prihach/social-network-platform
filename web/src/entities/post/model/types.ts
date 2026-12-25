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
  isSaved?: boolean;
};

export type PostReaction = {
  likesCount: number;
  isLiked: boolean;
  likesAvatars: string[];
  likesUserName: string | null;
};

export type CommentReactions = {
  reactions: { emoji: string; count: number }[];
  myReaction: string | null;
};
export type PostComment = CommentReactions & {
  id: number;
  ownerId: number;
  userName: string;
  avatarOwner: string | null;
  text: string;
  createdAt: string;
  rootId: number | null;
  replyToId: number | null;
  replyToName: string | null;
  repliesCount: number;
};
export type CommentAnchor = {
  id: number;
  unavailable: true;
  createdAt: string;
  repliesCount: number;
};
export type PostCommentEntry = PostComment | CommentAnchor;
export type CommentState = { commentsCount: number; rootId: number; root: PostCommentEntry | null };
export type PostCommentPage = {
  items: PostCommentEntry[];
  nextCursor: number | null;
  commentsCount: number;
};
export type CreatedComment = CommentState & { comment: PostComment };

export type PostCommentContext = {
  root: PostCommentEntry | null;
  comment: PostComment | null;
  commentsCount: number;
};
