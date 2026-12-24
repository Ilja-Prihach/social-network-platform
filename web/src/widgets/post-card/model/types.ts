import type { Post } from '@/entities/post';
import type { User } from '@/entities/user';

/**
 * View-model for PostCard widget.
 * Combines Post entity + User entity (author).
 */
export type PostCardVM = {
  commentsCount?: number;
  post: Post;
  author: User;
  likesCount?: number;
  isLiked?: boolean;
  isSaved?: boolean;
  isFollowing?: boolean;
  likesAvatars?: string[];
  likesUserName?: string | null;
};
