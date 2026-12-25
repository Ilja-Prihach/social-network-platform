import { baseApi } from '@/shared/api/baseApi';
import type {
  PostCommentPage,
  CreatedComment,
  CommentState,
  PostCommentContext,
  CommentReactions,
} from '../model/types';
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

export function getPublicPost(postId: string, signal?: AbortSignal, expectedViewerId?: string | null) {
  return baseApi<PublicPostDto>(`/api/v1/posts/${postId}`, { signal, headers: expectedViewerId === undefined ? undefined : { 'X-Expected-Viewer': expectedViewerId ?? 'guest' } });
}

export function updatePostComment(postId: string, commentId: number, text: string) {
  return baseApi<CreatedComment>(`/api/v1/posts/${postId}/comments/${commentId}`, {
    method: 'PUT',
    headers: { 'X-CSRF-Protection': '1' },
    body: { text },
  });
}

export function deletePostComment(postId: string, commentId: number) {
  return baseApi<CommentState>(`/api/v1/posts/${postId}/comments/${commentId}`, {
    method: 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}

export function getCommentReplies(
  postId: string,
  rootId: number,
  cursor: number | null,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ pageSize: '20' });
  if (cursor !== null) query.set('cursor', String(cursor));
  return baseApi<PostCommentPage>(`/api/v1/posts/${postId}/comments/${rootId}/replies?${query}`, {
    signal,
  });
}

export function createCommentReply(
  postId: string,
  targetId: number,
  text: string,
  requestId: string,
) {
  return baseApi<CreatedComment>(`/api/v1/posts/${postId}/comments/${targetId}/replies`, {
    method: 'POST',
    headers: { 'X-CSRF-Protection': '1' },
    body: { text, requestId },
  });
}

export function getCommentContext(postId: string, commentId: number, signal?: AbortSignal) {
  return baseApi<PostCommentContext>(`/api/v1/posts/${postId}/comments/${commentId}/context`, {
    signal,
  });
}

export function setCommentReaction(postId: string, commentId: number, emoji: string | null) {
  return baseApi<CommentReactions & { commentId: number }>(
    `/api/v1/posts/${postId}/comments/${commentId}/reaction`,
    {
      method: emoji === null ? 'DELETE' : 'PUT',
      headers: { 'X-CSRF-Protection': '1' },
      ...(emoji === null ? {} : { body: { emoji } }),
    },
  );
}
