'use client';

import { useEffect, useRef } from 'react';
import {
  useIsMutating,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { setProfileFollow } from '../api/profileApi.client';
import type { PublicProfile } from './types';
import content from '../profile-follow.content';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';

export type FollowViewer = { userId: string; profileId: number };
type FollowVariables = { profileId: number; actor: string; following: boolean };
type FollowPost = { ownerId?: number; isFollowing?: boolean };
type FeedFollowPost = { author: { id: string }; isFollowing?: boolean };

export function useFollow({
  profileId,
  isFollowing,
  viewer,
}: {
  profileId: number | null;
  isFollowing: boolean | undefined;
  viewer: FollowViewer | null | undefined;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const currentTarget = useRef(profileId);
  useEffect(() => {
    currentTarget.current = profileId;
    return () => {
      currentTarget.current = null;
    };
  }, [profileId]);
  const mutationKey = ['profile-follow', viewer?.userId, profileId];
  const pending = useIsMutating({ mutationKey }) > 0;
  const sameActor = (actor: string) =>
    queryClient.getQueryData<FollowViewer | null>(['me'])?.userId === actor;

  const mutation = useMutation<void, ApiError, FollowVariables>({
    mutationKey,
    mutationFn: ({ profileId, actor, following }) => {
      if (!sameActor(actor)) return Promise.reject({ status: 409, data: null });
      return setProfileFollow(profileId, following);
    },
    onSuccess: async (_, { profileId: target, actor, following }) => {
      if (!sameActor(actor)) return;
      const affected = (key: readonly unknown[]) =>
        (['public-profile', 'profile-posts', 'home-posts', 'home-post', 'discovery-recommendations', 'discovery-search'].includes(String(key[0])) &&
          key[2] === actor) ||
        (key[0] === 'my-profile-settings' && key[1] === actor);
      await queryClient.cancelQueries({ predicate: (q) => affected(q.queryKey) });
      if (!sameActor(actor)) return;
      queryClient.setQueriesData<PublicProfile>(
        { queryKey: ['public-profile', target, actor], exact: true },
        (cached) => cached && { ...cached, isFollowing: following },
      );
      queryClient.setQueriesData<FollowPost>(
        { queryKey: ['home-post'], predicate: (q) => q.queryKey[2] === actor },
        (cached) => (cached?.ownerId === target ? { ...cached, isFollowing: following } : cached),
      );
      queryClient.setQueriesData<InfiniteData<{ items: FollowPost[] }>>(
        { queryKey: ['profile-posts'], predicate: (q) => q.queryKey[2] === actor },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((post) =>
                post.ownerId === target ? { ...post, isFollowing: following } : post,
              ),
            })),
          },
      );
      queryClient.setQueriesData<InfiniteData<{ items: FeedFollowPost[] }>>(
        { queryKey: ['home-posts'], predicate: (q) => q.queryKey[2] === actor },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.author.id === String(target) ? { ...item, isFollowing: following } : item,
              ),
            })),
          },
      );
      // Keep the query (and its observers), but discard every old cursor and SSR seed.
      queryClient.setQueriesData<InfiniteData<{ items: FeedFollowPost[] }>>(
        { queryKey: ['home-posts', 'feed', actor], exact: true },
        (cached) => cached && { pages: [], pageParams: [] },
      );
      queryClient.setQueriesData<InfiniteData<{ items: FeedFollowPost[] }>>(
        { queryKey: ['home-posts', 'feed', actor], predicate: (q) => q.queryKey.length > 3 },
        (cached) => cached && { pages: [], pageParams: [] },
      );
      queryClient.setQueriesData<InfiniteData<unknown>>(
        { queryKey: ['discovery-recommendations', 'feed', actor] },
        (cached) => cached && { pages: [], pageParams: [] },
      );
      await queryClient.invalidateQueries({ predicate: (q) => affected(q.queryKey) });
      if (sameActor(actor) && currentTarget.current === target) router.refresh();
    },
    onError: (error, { actor, profileId: target }) => {
      if (!sameActor(actor) || currentTarget.current !== target) return;
      if (error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        router.push(getLocalizedUrl('/sign-in', locale));
      } else showAlert(text.failed.value, 'error');
    },
  });

  return {
    isPending: pending,
    onToggle: () => {
      if (
        viewer === undefined ||
        profileId === null ||
        !Number.isSafeInteger(profileId) ||
        profileId <= 0
      )
        return;
      if (!viewer) {
        router.push(getLocalizedUrl('/sign-in', locale));
        return;
      }
      if (
        viewer.profileId === profileId ||
        isFollowing === undefined ||
        !sameActor(viewer.userId) ||
        queryClient.isMutating({ mutationKey })
      )
        return;
      mutation.mutate({ profileId, actor: viewer.userId, following: !isFollowing });
    },
  };
}
