'use client';

import { useEffect, useRef } from 'react';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import {
  deletePostComment,
  updatePostComment,
  type PostComment,
  type CommentState,
} from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import content from '../post-comments.content';
import {
  cancelCommentReads,
  commentMutationKey,
  commentMutationScope,
  updateCommentState,
} from './commentCache';

type Action = { kind: 'update'; text: string } | { kind: 'delete' };
type Input = Action & { postId: string; commentId: number; actor: string };

export function useCommentActions(postId: string, commentId: number, actor: string | undefined) {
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
  const mutation = useMutation<CommentState & { comment?: PostComment }, ApiError, Input>({
    mutationKey,
    scope: commentMutationScope(postId, actor),
    mutationFn: (input) => {
      if (
        !sameActor(input.actor) ||
        current.current !== `${input.actor}:${input.postId}:${input.commentId}`
      )
        return Promise.reject({ status: 409, data: null });
      return input.kind === 'update'
        ? updatePostComment(input.postId, input.commentId, input.text)
        : deletePostComment(input.postId, input.commentId);
    },
    onSuccess: async (result, input) => {
      if (!sameActor(input.actor)) return;
      await cancelCommentReads(client, input.postId, input.actor);
      if (!sameActor(input.actor)) return;
      updateCommentState(
        client,
        input.postId,
        input.actor,
        result,
        input.kind === 'delete' ? input.commentId : undefined,
      );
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
      } else
        showAlert(
          input.kind === 'delete' ? text.deleteFailed.value : text.editFailed.value,
          'error',
        );
    },
  });
  return {
    pending,
    run: (action: Action, onSuccess?: () => void) => {
      if (
        !actor ||
        !sameActor(actor) ||
        current.current !== scope ||
        client.isMutating({ mutationKey })
      )
        return;
      mutation.mutate(
        { ...action, actor, postId, commentId },
        {
          onSuccess: () => {
            if (sameActor(actor) && current.current === scope) onSuccess?.();
          },
        },
      );
    },
  };
}
