'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDictionary } from 'next-intlayer';
import { getPublicPost } from '@/entities/post';
import type { PostViewerPost } from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import { PostViewerModal } from '@/widgets/post-viewer-modal';
import { mapPublicPostsToPostCardVM, type PostCardVM } from '@/widgets/post-card';
import { Button } from '@/shared/ui/Button';
import { isApiError } from '@/shared/api/types';
import { mapPostCardVmToViewerPost } from '../model/mapPostCardVmToViewerPost';
import content from './home-post-viewer.content';
import styles from './HomePostViewer.module.scss';

type Props = {
  items: PostCardVM[];
  viewerId: string | null | undefined;
  mode: 'feed' | 'preview';
  onViewingChange: (open: boolean) => void;
};

export function HomePostViewer({ items, viewerId, mode, onViewingChange }: Props) {
  const params = useSearchParams();
  const postId = params?.get('postId') ?? null;
  const rawComment = params?.get('commentId');
  const focusCommentId =
    rawComment == null
      ? undefined
      : /^[1-9][0-9]*$/.test(rawComment) && Number(rawComment) <= 2147483647
        ? Number(rawComment)
        : 0;
  const valid = postId !== null && /^[1-9][0-9]*$/.test(postId) && Number(postId) <= 2147483647;
  const router = useRouter();
  const pathname = usePathname();
  const text = useDictionary(content);
  const client = useQueryClient();
  const previous = useRef(postId);
  const openedFromFeed = useRef(false);
  const sameActor = () => {
    const me = client.getQueryData<MeResponse | null>(['me']);
    return me !== undefined && (me?.userId ?? null) === viewerId;
  };
  const source = items.find((item) => item.post.id === postId);
  const query = useQuery({
    queryKey: ['home-post', postId, viewerId],
    queryFn: async ({ signal }): Promise<PostViewerPost> => {
      if (!postId || !sameActor()) throw { status: 409, data: null };
      const dto = await getPublicPost(postId, signal);
      if (!sameActor()) throw { status: 409, data: null };
      return mapPostCardVmToViewerPost(mapPublicPostsToPostCardVM([dto])[0]);
    },
    initialData: valid && source ? mapPostCardVmToViewerPost(source) : undefined,
    enabled: valid && viewerId !== undefined && sameActor(),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (previous.current === null && postId !== null) openedFromFeed.current = true;
    previous.current = postId;
    onViewingChange(postId !== null);
    if (postId && client.getQueryData(['home-posts', mode, viewerId]))
      void client.cancelQueries({ queryKey: ['home-posts', mode, viewerId], exact: true });
    return () => onViewingChange(false);
  }, [postId, mode, viewerId, client, onViewingChange]);
  const close = () => {
    if (openedFromFeed.current) {
      router.back();
      return;
    }
    const next = new URLSearchParams(params?.toString() ?? '');
    next.delete('postId');
    next.delete('commentId');
    const target = pathname ?? window.location.pathname;
    router.replace(next.size ? `${target}?${next}` : target, { scroll: false });
  };
  if (postId === null) return null;
  if (!valid || query.isError || query.isPending)
    return (
      <div className={styles.overlay}>
        <div className={styles.state} role={query.isError || !valid ? 'alert' : 'status'}>
          <p>
            {!valid || (isApiError(query.error) && query.error.status === 404)
              ? text.unavailable.value
              : query.isError
                ? text.failed.value
                : text.loading.value}
          </p>
          {query.isError && (
            <Button
              variant="secondary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {text.retry.value}
            </Button>
          )}
          <Button variant="text" onClick={close}>
            {text.back.value}
          </Button>
        </div>
      </div>
    );
  return (
    <PostViewerModal
      key={`${viewerId}:${postId}`}
      post={query.data}
      focusCommentId={focusCommentId}
      isOwner={query.data.ownerId === client.getQueryData<MeResponse | null>(['me'])?.profileId}
      isFriendPost={false}
      onClose={close}
    />
  );
}
