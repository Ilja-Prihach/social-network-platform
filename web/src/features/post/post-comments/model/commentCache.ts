import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';
import type { PostCommentPage, PostViewerPost } from '@/entities/post';

type PostPage = { items: { id?: string; post?: { id: string }; commentsCount?: number }[] };
export const commentKey = (postId: string | undefined, actor: string | null | undefined) =>
  ['post-comments', postId, actor ?? 'guest'] as const;
export const commentMutationKey = (postId: string | undefined, actor: string | null | undefined) =>
  ['post-comment-write', actor, postId] as const;
export const commentMutationScope = (
  postId: string | undefined,
  actor: string | null | undefined,
) => ({ id: `comment:${actor}:${postId}` });

function containsPost(query: Query, postId: string): boolean {
  const data = query.state.data as InfiniteData<PostPage> | undefined;
  return (
    data?.pages.some((page) => page.items.some((item) => (item.post?.id ?? item.id) === postId)) ??
    false
  );
}

export async function cancelCommentReads(client: QueryClient, postId: string, actor: string) {
  const affected = (q: Query) => {
    if (q.queryKey[2] !== actor) return false;
    if (q.queryKey[0] === 'post-comments' || q.queryKey[0] === 'home-post')
      return q.queryKey[1] === postId;
    return (
      ['home-posts', 'profile-posts'].includes(String(q.queryKey[0])) && containsPost(q, postId)
    );
  };
  // Initial reads have nothing to patch: let them settle before applying the confirmed result.
  const initial = client
    .getQueryCache()
    .findAll({ predicate: (q) => affected(q) && q.state.data === undefined })
    .map((q) => q.promise);
  await client.cancelQueries({ predicate: (q) => affected(q) && q.state.data !== undefined });
  await Promise.allSettled(initial);
}

export function updateCommentCounts(
  client: QueryClient,
  postId: string,
  actor: string,
  count: number,
) {
  client.setQueriesData<InfiniteData<PostPage>>(
    {
      predicate: (q) =>
        q.queryKey[2] === actor &&
        ['home-posts', 'profile-posts'].includes(String(q.queryKey[0])) &&
        containsPost(q, postId),
    },
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          items: page.items.map((item) =>
            (item.post?.id ?? item.id) === postId ? { ...item, commentsCount: count } : item,
          ),
        })),
      },
  );
  client.setQueriesData<PostViewerPost>(
    { queryKey: ['home-post', postId, actor], exact: true },
    (cached) => cached && { ...cached, commentsCount: count },
  );
  client.setQueryData<InfiniteData<PostCommentPage>>(
    commentKey(postId, actor),
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          commentsCount: count,
          nextCursor: count === 0 ? null : page.nextCursor,
        })),
      },
  );
}
