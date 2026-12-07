import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';
import type {
  PostCommentPage,
  PostViewerPost,
  CommentState,
  PostComment,
  PostCommentContext,
  CommentReactions,
} from '@/entities/post';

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

export async function cancelCommentReads(
  client: QueryClient,
  postId: string,
  actor: string,
  includePostReads = true,
) {
  const affected = (q: Query) => {
    if (q.queryKey[2] !== actor) return false;
    if (
      !includePostReads &&
      ['home-post', 'home-posts', 'profile-posts'].includes(String(q.queryKey[0]))
    )
      return false;
    if (
      ['post-comments', 'post-comment-replies', 'post-comment-context', 'home-post'].includes(
        String(q.queryKey[0]),
      )
    )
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
  client.setQueriesData<PostCommentContext>(
    { queryKey: ['post-comment-context', postId, actor] },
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

export const replyKey = (postId: string, actor: string | null | undefined, rootId: number) =>
  ['post-comment-replies', postId, actor ?? 'guest', rootId] as const;

export function updateCommentState(
  client: QueryClient,
  postId: string,
  actor: string,
  state: CommentState & { comment?: PostComment },
  removedId?: number,
) {
  client.setQueryData<InfiniteData<PostCommentPage>>(
    commentKey(postId, actor),
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          items: page.items.flatMap((item) =>
            item.id === state.rootId ? (state.root ? [state.root] : []) : [item],
          ),
        })),
      },
  );
  client.setQueryData<InfiniteData<PostCommentPage>>(
    replyKey(postId, actor, state.rootId),
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          items: page.items
            .filter((item) => item.id !== removedId)
            .map((item) =>
              item.id === state.comment?.id
                ? state.comment
                : removedId !== undefined &&
                    !('unavailable' in item) &&
                    item.replyToId === removedId
                  ? { ...item, replyToName: null }
                  : item,
            ),
        })),
      },
  );
  client.setQueriesData<PostCommentContext>(
    { queryKey: ['post-comment-context', postId, actor] },
    (cached) => {
      if (!cached) return cached;
      const sameRoot = cached.root?.id === state.rootId;
      let comment = cached.comment;
      if (comment?.id === removedId || (sameRoot && !state.root)) comment = null;
      else if (comment && comment.id === state.comment?.id) comment = state.comment;
      else if (comment && removedId !== undefined && comment.replyToId === removedId)
        comment = { ...comment, replyToName: null };
      return { ...cached, root: sameRoot ? state.root : cached.root, comment };
    },
  );
  updateCommentCounts(client, postId, actor, state.commentsCount);
}

export const commentContextKey = (
  postId: string | undefined,
  actor: string | null | undefined,
  commentId: number | undefined,
) => ['post-comment-context', postId, actor ?? 'guest', commentId] as const;

export function updateCommentReaction(
  client: QueryClient,
  postId: string,
  actor: string,
  result: CommentReactions & { commentId: number },
) {
  const data = { reactions: result.reactions, myReaction: result.myReaction };
  const update = (item: PostComment) =>
    item.id === result.commentId ? { ...item, ...data } : item;
  client.setQueriesData<InfiniteData<PostCommentPage>>(
    {
      predicate: (query) =>
        query.queryKey[1] === postId &&
        query.queryKey[2] === actor &&
        ['post-comments', 'post-comment-replies'].includes(String(query.queryKey[0])),
    },
    (cached) =>
      cached && {
        ...cached,
        pages: cached.pages.map((page) => ({
          ...page,
          items: page.items.map((item) => ('unavailable' in item ? item : update(item))),
        })),
      },
  );
  client.setQueriesData<PostCommentContext>(
    { queryKey: ['post-comment-context', postId, actor] },
    (cached) =>
      cached && {
        ...cached,
        root: cached.root && !('unavailable' in cached.root) ? update(cached.root) : cached.root,
        comment: cached.comment ? update(cached.comment) : null,
      },
  );
}
