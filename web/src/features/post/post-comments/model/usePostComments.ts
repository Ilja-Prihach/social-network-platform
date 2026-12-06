'use client';

import { useEffect, useRef, useState } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useIsMutating,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import {
  createPostComment,
  getCommentContext,
  createCommentReply,
  type PostComment,
  getPostComments,
  type CreatedComment,
  type PostCommentPage,
} from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError, type ApiError } from '@/shared/api/types';
import content from '../post-comments.content';
import {
  cancelCommentReads,
  commentKey,
  commentMutationKey,
  commentMutationScope,
  updateCommentCounts,
  updateCommentState,
  replyKey,
  commentContextKey,
} from './commentCache';

type Draft = { scope: string; text: string; requestId: string; error: string | null };
type Submission = {
  postId: string;
  actor: string;
  scope: string;
  baseScope: string;
  replyToId: number | null;
  text: string;
  requestId: string;
};

export function usePostComments(
  postId: string | undefined,
  userId: string | null | undefined,
  initialCount?: number,
  load = false,
  focusId?: number,
) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const baseScope = `${userId ?? 'guest'}:${postId}`;
  const [target, setTarget] = useState<{ scope: string; comment: PostComment } | null>(null);
  const replyTo = target?.scope === baseScope ? target.comment : null;
  const scope = `${baseScope}:${replyTo?.id ?? 'root'}`;
  const current = useRef<string | null>(scope);
  useEffect(() => {
    current.current = scope;
    return () => {
      current.current = null;
    };
  }, [scope]);
  const [form, setForm] = useState<Draft>({ scope, text: '', requestId: '', error: null });
  const [confirmed, setConfirmed] = useState<{
    scope: string;
    count: number;
    commentId: number;
    rootId: number | null;
  } | null>(null);
  const draft = form.scope === scope ? form.text : '';
  const queryKey = commentKey(postId, userId);
  const mutationKey = commentMutationKey(postId, userId);
  const pending = useIsMutating({ mutationKey }) > 0;
  const sameActor = (actor: string | null) => {
    const me = queryClient.getQueryData<MeResponse | null>(['me']);
    return actor === null ? me === null : me?.userId === actor;
  };
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam, signal }) => {
      if (!postId || !sameActor(userId ?? null)) throw { status: 409, data: null };
      const page = await getPostComments(postId, pageParam, signal);
      if (!sameActor(userId ?? null)) throw { status: 409, data: null };
      return page;
    },
    getNextPageParam: (page) => page.nextCursor,
    enabled: load && Boolean(postId) && userId !== undefined && sameActor(userId ?? null),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const context = useQuery({
    queryKey: commentContextKey(postId, userId, focusId),
    queryFn: async ({ signal }) => {
      if (!postId || focusId === undefined || !sameActor(userId ?? null))
        throw { status: 409, data: null };
      const result = await getCommentContext(postId, focusId, signal);
      if (!sameActor(userId ?? null)) throw { status: 409, data: null };
      return { ...result, focusToken: crypto.randomUUID() };
    },
    enabled:
      load &&
      Boolean(postId) &&
      focusId !== undefined &&
      userId !== undefined &&
      sameActor(userId ?? null),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const mutation = useMutation<CreatedComment, ApiError, Submission>({
    mutationKey,
    scope: commentMutationScope(postId, userId),
    mutationFn: (input) => {
      if (!sameActor(input.actor)) return Promise.reject({ status: 409, data: null });
      return input.replyToId === null
        ? createPostComment(input.postId, input.text, input.requestId)
        : createCommentReply(input.postId, input.replyToId, input.text, input.requestId);
    },
    onSuccess: async (result, input) => {
      if (!sameActor(input.actor)) return;
      const key = ['post-comments', input.postId, input.actor];
      await cancelCommentReads(queryClient, input.postId, input.actor);
      if (!sameActor(input.actor)) return;
      if (current.current === input.scope)
        setConfirmed({
          scope: input.baseScope,
          rootId: input.replyToId === null ? null : result.rootId,
          count: result.commentsCount,
          commentId: result.comment.id,
        });
      setForm((value) =>
        value.scope === input.scope && value.requestId === input.requestId
          ? { ...value, text: '', requestId: '', error: null }
          : value,
      );
      updateCommentCounts(queryClient, input.postId, input.actor, result.commentsCount);
      // Reset the cursor chain: a plain append could hide intervening comments from other authors.
      // A failed reread is a list error; the confirmed POST must never be resubmitted with a new key.
      if (input.replyToId === null) await queryClient.resetQueries({ queryKey: key, exact: true });
      else {
        updateCommentState(queryClient, input.postId, input.actor, result);
        await queryClient.resetQueries({
          queryKey: replyKey(input.postId, input.actor, result.rootId),
          exact: true,
        });
      }
    },
    onError: (error, input) => {
      if (!sameActor(input.actor) || current.current !== input.scope) return;
      if (error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        router.push(getLocalizedUrl('/sign-in', locale));
      }
      setForm((value) =>
        value.scope === input.scope && value.requestId === input.requestId
          ? { ...value, error: text.failed.value }
          : value,
      );
    },
  });
  const tooLong = Array.from(draft.trim()).length > 2000;
  const items = load
    ? [
        ...new Map(
          query.data?.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
        ).values(),
      ].reverse()
    : [];
  if (load && context.data?.root) {
    const index = items.findIndex((item) => item.id === context.data.root!.id);
    if (index >= 0) items[index] = context.data.root;
    else {
      items.push(context.data.root);
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
    }
  }
  const count = load
    ? (context.data?.commentsCount ??
      query.data?.pages[0]?.commentsCount ??
      (confirmed?.scope === baseScope ? confirmed.count : initialCount))
    : initialCount;
  const { isSuccess, hasNextPage, isFetching, fetchNextPage, refetch } = query;
  const emptyReread = useRef<string | null>(null);
  useEffect(() => {
    if (!load) return;
    if (items.length || count === 0) {
      emptyReread.current = null;
      return;
    }
    if (!isSuccess || !count || isFetching) return;
    if (hasNextPage) {
      void fetchNextPage({ cancelRefetch: false });
      return;
    }
    if (emptyReread.current === baseScope) return;
    emptyReread.current = baseScope;
    // New comments may exist above an exhausted old cursor: recover one latest page, once.
    queryClient.setQueryData<InfiniteData<PostCommentPage>>(
      commentKey(postId, userId),
      (cached) =>
        cached && {
          ...cached,
          pages: cached.pages.slice(0, 1),
          pageParams: cached.pageParams.slice(0, 1),
        },
    );
    void refetch({ cancelRefetch: false });
  }, [
    load,
    isSuccess,
    count,
    items.length,
    hasNextPage,
    isFetching,
    fetchNextPage,
    refetch,
    baseScope,
    postId,
    userId,
    queryClient,
  ]);

  return {
    query,
    context,
    focusId,
    items,
    submittedId:
      confirmed?.scope === baseScope && confirmed.rootId === null ? confirmed.commentId : undefined,
    submittedReply:
      confirmed?.scope === baseScope && confirmed.rootId !== null
        ? { id: confirmed.commentId, rootId: confirmed.rootId }
        : undefined,
    replyLabel: replyTo ? text.replyingTo.value.replace('{name}', () => replyTo.userName) : null,
    cancelReplyLabel: text.cancel.value,
    replyTargetId: replyTo?.id,
    chooseReply: (comment: PostComment | null) => {
      if (userId === undefined) return;
      if (!userId) {
        router.push(getLocalizedUrl('/sign-in', locale));
        return;
      }
      if (!sameActor(userId)) return;
      if ((comment?.id ?? null) === (replyTo?.id ?? null)) return;
      setTarget(comment ? { scope: baseScope, comment } : null);
      setForm({
        scope: `${baseScope}:${comment?.id ?? 'root'}`,
        text: draft,
        requestId: crypto.randomUUID(),
        error: null,
      });
    },
    draft,
    error: tooLong ? text.tooLong.value : form.scope === scope ? form.error : null,
    count,
    isPending: pending,
    canSubmit: Boolean(draft.trim()) && !tooLong && !pending && userId !== undefined,
    onChange: (value: string) =>
      setForm({ scope, text: value, requestId: crypto.randomUUID(), error: null }),
    submit: () => {
      if (
        !postId ||
        !draft.trim() ||
        tooLong ||
        pending ||
        userId === undefined ||
        queryClient.isMutating({ mutationKey })
      )
        return;
      if (!userId) {
        router.push(getLocalizedUrl('/sign-in', locale));
        return;
      }
      if (!sameActor(userId)) return;
      mutation.mutate({
        postId,
        actor: userId,
        scope,
        baseScope,
        replyToId: replyTo?.id ?? null,
        text: draft.trim(),
        requestId: form.requestId,
      });
    },
    listError:
      query.isError &&
      (isApiError(query.error) && query.error.status === 404
        ? text.unavailable.value
        : text.loadFailed.value),
  };
}
