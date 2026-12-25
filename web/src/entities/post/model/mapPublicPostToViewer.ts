import type { PublicPostDto } from '../api/publicPosts.shared';
import type { PostViewerPost } from './types';
export function mapPublicPostToViewer(p: PublicPostDto): PostViewerPost {
  return { id: String(p.id), ownerId: p.ownerId, isFollowing: p.isFollowing, isSaved: p.isSaved,
    commentsCount: p.commentsCount, likesCount: p.likesCount, isLiked: p.isLiked,
    likesAvatars: p.likesAvatars, likesUserName: p.likesUserName, createdAt: p.createdAt,
    text: p.description, userName: p.userName, avatarOwner: p.avatarOwner ?? undefined,
    media: p.images.map((image) => ({ id: image.uploadId, type: 'image', src: image.url })) };
}
