'use client';

import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient, useIsMutating } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { setCommentReaction, type CommentReactions } from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import content from '../post-comments.content';
import {
  cancelCommentReads,
  commentMutationKey,
  commentMutationScope,
  updateCommentReaction,
} from './commentCache';

type Input = { actor: string; postId: string; commentId: number; emoji: string | null };

export function useCommentReaction(postId: string, commentId: number, actor?: string) {
  const client = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const scope = `${actor}:${postId}:${commentId}`;
  const current = useRef<string | null>(scope);
  useEffect(() => {
    current.current = scope;
    return () => {
      current.current = null;
    };
  }, [scope]);
  const sameActor = (id: string) => client.getQueryData<MeResponse | null>(['me'])?.userId === id;
  const mutationKey = commentMutationKey(postId, actor);
  const pending = useIsMutating({ mutationKey }) > 0;
  const mutation = useMutation<CommentReactions & { commentId: number }, ApiError, Input>({
    mutationKey,
    scope: commentMutationScope(postId, actor),
    mutationFn: (input) => {
      if (
        !sameActor(input.actor) ||
        current.current !== `${input.actor}:${input.postId}:${input.commentId}`
      )
        return Promise.reject({ status: 409, data: null });
      return setCommentReaction(input.postId, input.commentId, input.emoji);
    },
    onSuccess: async (result, input) => {
      if (!sameActor(input.actor)) return;
      await cancelCommentReads(client, input.postId, input.actor, false);
      if (sameActor(input.actor)) updateCommentReaction(client, input.postId, input.actor, result);
    },
    onError: (error, input) => {
      if (
        !sameActor(input.actor) ||
        current.current !== `${input.actor}:${input.postId}:${input.commentId}`
      )
        return;
      if (error.status === 401) {
        void client.invalidateQueries({ queryKey: ['me'], exact: true });
        router.push(getLocalizedUrl('/sign-in', locale));
      } else showAlert(text.reactionFailed.value, 'error');
    },
  });
  return {
    pending,
    pick: (emoji: string | null) => {
      if (!actor) {
        router.push(getLocalizedUrl('/sign-in', locale));
        return;
      }
      if (!sameActor(actor) || current.current !== scope || client.isMutating({ mutationKey }))
        return;
      mutation.mutate({ actor, postId, commentId, emoji });
    },
  };
}
