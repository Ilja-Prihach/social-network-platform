'use client';

import { useRouter } from 'next/navigation';
import type { MeResponse } from '@/entities/user/api/me';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import type { ProfilePostsPage } from '@/entities/profile';
import type { Post } from '@/entities/post';
import { deletePost, updatePost } from '@/entities/post';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';

type UpdatePostVariables = {
  postId: string;
  description: string;
};

type UsePostMutationsParams = {
  isCurrentPost: (postId: string) => boolean;
  onDeleteSuccess: () => void;
  onUpdateSuccess: (description: string) => void;
  messages: {
    deleteSuccess: string;
    deleteFailed: string;
    updateSuccess: string;
    updateFailed: string;
  };
};

export function usePostMutations({
  isCurrentPost,
  onDeleteSuccess,
  onUpdateSuccess,
  messages,
}: UsePostMutationsParams) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const actor = () => queryClient.getQueryData<MeResponse | null>(['me']);

  const invalidatePostLists = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['home-posts'], refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: ['profile-posts'], refetchType: 'all' }),
      queryClient.invalidateQueries({ queryKey: ['saved-posts'] }),
      queryClient.invalidateQueries({ queryKey: ['discovery-search'] }),
      queryClient.invalidateQueries({ queryKey: ['discovery-tags'] }),
    ]);
  };

  const updatePostCaches = async (postId: string, profileId?: number, description?: string) => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ['home-posts'] }),
      queryClient.cancelQueries({ queryKey: ['profile-posts', profileId] }),
    ]);
    queryClient.setQueriesData<InfiniteData<ProfilePostsPage>>(
      { queryKey: ['profile-posts', profileId] },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items:
              description === undefined
                ? page.items.filter((post) => post.id !== postId)
                : page.items.map((post) =>
                    post.id === postId ? { ...post, text: description } : post,
                  ),
            totalCount:
              description === undefined ? Math.max(0, page.totalCount - 1) : page.totalCount,
          })),
        },
    );
    queryClient.setQueriesData<
      InfiniteData<{ items: { post: Post }[]; nextCursorPostId: number | null }>
    >(
      { queryKey: ['home-posts'] },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items:
              description === undefined
                ? page.items.filter(({ post }) => post.id !== postId)
                : page.items.map((item) =>
                    item.post.id === postId
                      ? { ...item, post: { ...item.post, text: description } }
                      : item,
                  ),
          })),
        },
    );
    void invalidatePostLists();
  };

  const deletePostMutation = useMutation<void, ApiError, string, MeResponse | null | undefined>({
    mutationFn: deletePost,
    onMutate: actor,
    onSuccess: async (_, postId, initiator) => {
      if (initiator?.userId === actor()?.userId && isCurrentPost(postId)) {
        showAlert(messages.deleteSuccess, 'success');
        onDeleteSuccess();
      }
      await updatePostCaches(postId, initiator?.profileId);
    },
    onError: (_, postId, initiator) => {
      if (initiator?.userId === actor()?.userId && isCurrentPost(postId))
        showAlert(messages.deleteFailed, 'error');
    },
  });

  const updatePostMutation = useMutation<
    void,
    ApiError,
    UpdatePostVariables,
    MeResponse | null | undefined
  >({
    mutationFn: ({ postId, description }) => updatePost(postId, { description }),
    onMutate: actor,
    onSuccess: async (_, variables, initiator) => {
      if (initiator?.userId === actor()?.userId && isCurrentPost(variables.postId)) {
        onUpdateSuccess(variables.description.trim());
        router.refresh();
        showAlert(messages.updateSuccess, 'success');
      }
      await updatePostCaches(variables.postId, initiator?.profileId, variables.description.trim());
    },
    onError: (_, variables, initiator) => {
      if (initiator?.userId === actor()?.userId && isCurrentPost(variables.postId))
        showAlert(messages.updateFailed, 'error');
    },
  });

  return {
    isActionPending: deletePostMutation.isPending || updatePostMutation.isPending,
    deletePostById: deletePostMutation.mutate,
    updatePostById: updatePostMutation.mutate,
    isDeletePending: deletePostMutation.isPending,
    isUpdatePending: updatePostMutation.isPending,
  };
}
