import { baseApi } from '@/shared/api/baseApi';
import type { PublicPostDto } from './publicPosts.shared';

export type FeedTab = 'for-you' | 'following' | 'popular';
export type FeedTag = { tag: string; postsCount: number };
export type ProfileCandidate = { profileId: number; userName: string; avatar: string | null; isFollowing: boolean };
export type DiscoveryPage<T> = { items: T[]; nextCursor: string | null };
export type SearchKind = 'posts' | 'profiles' | 'tags';
const headers = (viewer: string | null) => ({ 'X-Expected-Viewer': viewer ?? 'guest' });

export function discoveryRead<T>(path: string, viewer: string | null, signal?: AbortSignal) {
  return baseApi<T>(path, { signal, headers: headers(viewer) });
}
export function getDiscoveryFeed(tab: FeedTab, tag: string | null, cursor: string | null, limit: number, viewer: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ tab, limit: String(limit) });
  if (tag) query.set('tag', tag);
  if (cursor) query.set('cursor', cursor);
  return discoveryRead<DiscoveryPage<PublicPostDto>>(`/api/v1/feed?${query}`, viewer, signal);
}
export function getSavedPosts(cursor: string | null, viewer: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '12' });
  if (cursor) query.set('cursor', cursor);
  return discoveryRead<DiscoveryPage<PublicPostDto>>(`/api/v1/saved-posts?${query}`, viewer, signal);
}
export function searchDiscovery<K extends SearchKind>(q: string, kind: K, cursor: string | null, viewer: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ q, kind, limit: '12' });
  if (cursor) query.set('cursor', cursor);
  return discoveryRead<DiscoveryPage<K extends 'posts' ? PublicPostDto : K extends 'profiles' ? ProfileCandidate : FeedTag>>(`/api/v1/search?${query}`, viewer, signal);
}
export function setPostSaved(postId: string, saved: boolean, viewer: string) {
  return baseApi<{ isSaved: boolean }>(`/api/v1/posts/${postId}/saved`, { method: saved ? 'PUT' : 'DELETE', body: {}, headers: { ...headers(viewer), 'X-CSRF-Protection': '1' } });
}
