import { baseApi } from '@/shared/api/baseApi';
import type { PostCommentPage, CreatedComment } from '../model/types';
import type { PublicPostDto } from './publicPosts.shared';

export function getPostComments(postId: string, cursor: number | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ pageSize: '20' });
  if (cursor !== null) query.set('cursor', String(cursor));
  return baseApi<PostCommentPage>(`/api/v1/posts/${postId}/comments?${query}`, { signal });
}

export function createPostComment(postId: string, text: string, requestId: string) {
  return baseApi<CreatedComment>(`/api/v1/posts/${postId}/comments`, {
    method: 'POST',
    headers: { 'X-CSRF-Protection': '1' },
    body: { text, requestId },
  });
}

export function getPublicPost(postId: string, signal?: AbortSignal) {
  return baseApi<PublicPostDto>(`/api/v1/posts/${postId}`, { signal });
}

export function updatePostComment(postId: string, commentId: number, text: string) {
  return baseApi<CreatedComment>(`/api/v1/posts/${postId}/comments/${commentId}`, {
    method: 'PUT',
    headers: { 'X-CSRF-Protection': '1' },
    body: { text },
  });
}

export function deletePostComment(postId: string, commentId: number) {
  return baseApi<{ commentsCount: number }>(`/api/v1/posts/${postId}/comments/${commentId}`, {
    method: 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}
