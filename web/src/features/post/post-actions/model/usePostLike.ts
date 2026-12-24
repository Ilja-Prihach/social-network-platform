'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { setPostLike, type Post, type PostReaction, type PostViewerPost } from '@/entities/post';
import type { ProfilePostsPage } from '@/entities/profile';
import type { MeResponse } from '@/entities/user/api/me';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import content from './post-actions.content';

type LikeVariables = { source: PostViewerPost; actor: string; liked: boolean };

export function usePostLike(post: PostViewerPost | null, userId?: string | null) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const currentPost = useRef(post?.id);
  useEffect(() => {
    currentPost.current = post?.id;
    return () => {
      currentPost.current = undefined;
    };
  }, [post?.id]);
  const [confirmed, setConfirmed] = useState<{
    source: PostViewerPost;
    actor: string;
    data: PostReaction;
  } | null>(null);
  const reaction =
    confirmed?.source === post && confirmed?.actor === userId ? confirmed.data : post;
  const sameActor = (id: string) =>
    queryClient.getQueryData<MeResponse | null>(['me'])?.userId === id;

  const mutation = useMutation<PostReaction, ApiError, LikeVariables>({
    mutationFn: ({ source, liked }) => setPostLike(source.id, liked),
    onSuccess: async (data, { source, actor }) => {
      const mine = (key: readonly unknown[]) => key[2] === actor;
      await queryClient.cancelQueries({
        predicate: (q) =>
          (['home-posts', 'profile-posts'].includes(String(q.queryKey[0])) && mine(q.queryKey)) ||
          (q.queryKey[0] === 'home-post' && q.queryKey[1] === source.id && mine(q.queryKey)),
      });
      queryClient.setQueriesData<PostViewerPost>(
        { queryKey: ['home-post', source.id, actor], exact: true },
        (cached) => cached && { ...cached, ...data },
      );
      queryClient.setQueriesData<InfiniteData<ProfilePostsPage>>(
        { queryKey: ['profile-posts'], predicate: (q) => mine(q.queryKey) },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === source.id ? { ...item, ...data } : item,
              ),
            })),
          },
      );
      queryClient.setQueriesData<
        InfiniteData<{ items: ({ post: Post } & Partial<PostReaction>)[] }>
      >(
        { queryKey: ['home-posts'], predicate: (q) => mine(q.queryKey) },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.post.id === source.id ? { ...item, ...data } : item,
              ),
            })),
          },
      );
      if (sameActor(actor) && currentPost.current === source.id) {
        setConfirmed({ source, actor, data });
        router.refresh();
      }
      if (sameActor(actor)) queryClient.setQueriesData<InfiniteData<unknown>>({ queryKey: ['home-posts', 'feed', actor], predicate: (q) => q.queryKey.length > 3 }, (cached) => cached && { pages: [], pageParams: [] });
      void queryClient.invalidateQueries({ queryKey: ['saved-posts', 'feed', actor] });
      void queryClient.invalidateQueries({ queryKey: ['discovery-search'], predicate: (q) => q.queryKey[2] === actor });
      void queryClient.invalidateQueries({ queryKey: ['home-posts'], refetchType: 'active' });
      void queryClient.invalidateQueries({ queryKey: ['profile-posts'], refetchType: 'active' });
    },
    onError: (error, { source, actor }) => {
      if (!sameActor(actor) || currentPost.current !== source.id) return;
      if (error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        router.push(getLocalizedUrl('/sign-in', locale));
      } else showAlert(text.likeFailed.value, 'error');
    },
  });

  return {
    isLiked: Boolean(reaction?.isLiked),
    likesCount: reaction?.likesCount,
    likesAvatars: reaction?.likesAvatars ?? [],
    likesUserName: reaction?.likesUserName ?? null,
    isLikePending: mutation.isPending,
    onLike: () => {
      if (!post || mutation.isPending || userId === undefined) return;
      if (!userId) {
        router.push(getLocalizedUrl('/sign-in', locale));
        return;
      }
      mutation.mutate({ source: post, actor: userId, liked: !reaction?.isLiked });
    },
  };
}
