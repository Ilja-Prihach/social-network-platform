'use client';

import { useEffect, useRef, useState } from 'react';
import {
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { createPostComment, getPostComments, type CreatedComment } from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError, type ApiError } from '@/shared/api/types';
import content from '../post-comments.content';

type Draft = { scope: string; text: string; requestId: string; error: string | null };
type Submission = { postId: string; actor: string; scope: string; text: string; requestId: string };

export function usePostComments(
  postId: string | undefined,
  userId: string | null | undefined,
  initialCount?: number,
  load = false,
) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const scope = `${userId ?? 'guest'}:${postId}`;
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
    source: number | undefined;
    commentId: number;
  } | null>(null);
  const draft = form.scope === scope ? form.text : '';
  const queryKey = ['post-comments', postId, userId ?? 'guest'];
  const mutationKey = ['create-post-comment', userId, postId];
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
  const mutation = useMutation<CreatedComment, ApiError, Submission>({
    mutationKey,
    mutationFn: (input) => {
      if (!sameActor(input.actor)) return Promise.reject({ status: 409, data: null });
      return createPostComment(input.postId, input.text, input.requestId);
    },
    onSuccess: async (result, input) => {
      if (!sameActor(input.actor)) return;
      const key = ['post-comments', input.postId, input.actor];
      await queryClient.cancelQueries({
        predicate: (q) => {
          if (q.queryKey[2] !== input.actor) return false;
          if (q.queryKey[0] === 'post-comments') return q.queryKey[1] === input.postId;
          if (!['home-posts', 'profile-posts'].includes(String(q.queryKey[0]))) return false;
          const cached = q.state.data as
            InfiniteData<{ items: { id?: string; post?: { id: string } }[] }> | undefined;
          return (
            cached?.pages.some((page) =>
              page.items.some((item) => (item.post?.id ?? item.id) === input.postId),
            ) ?? false
          );
        },
      });
      if (!sameActor(input.actor)) return;
      if (current.current === input.scope)
        setConfirmed({
          scope: input.scope,
          count: result.commentsCount,
          source: initialCount,
          commentId: result.comment.id,
        });
      setForm((value) =>
        value.scope === input.scope && value.requestId === input.requestId
          ? { ...value, text: '', requestId: '', error: null }
          : value,
      );
      queryClient.setQueriesData<InfiniteData<{ items: { id: string; commentsCount?: number }[] }>>(
        { queryKey: ['profile-posts'], predicate: (q) => q.queryKey[2] === input.actor },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === input.postId ? { ...item, commentsCount: result.commentsCount } : item,
              ),
            })),
          },
      );
      queryClient.setQueriesData<
        InfiniteData<{ items: { post: { id: string }; commentsCount?: number }[] }>
      >(
        { queryKey: ['home-posts'], predicate: (q) => q.queryKey[2] === input.actor },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.post.id === input.postId
                  ? { ...item, commentsCount: result.commentsCount }
                  : item,
              ),
            })),
          },
      );
      // Reset the cursor chain: a plain append could hide intervening comments from other authors.
      // A failed reread is a list error; the confirmed POST must never be resubmitted with a new key.
      await queryClient.resetQueries({ queryKey: key, exact: true });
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
  return {
    query,
    items,
    submittedId: confirmed?.scope === scope ? confirmed.commentId : undefined,
    draft,
    error: tooLong ? text.tooLong.value : form.scope === scope ? form.error : null,
    count:
      (load ? query.data?.pages[0]?.commentsCount : undefined) ??
      (confirmed?.scope === scope && confirmed.source === initialCount
        ? confirmed.count
        : initialCount),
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
