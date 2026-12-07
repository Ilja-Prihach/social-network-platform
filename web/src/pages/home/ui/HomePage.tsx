'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useLocale } from 'next-intlayer';
import styles from './HomePage.module.scss';
import { FeedPostCard, PostCard } from '@/widgets/post-card';
import { PeopleCounter } from '@/widgets/people-counter';
import { useMe } from '@/features/auth/model/useMe';
import { HomeQueryBridge } from './HomeQueryBridge';
import { useHomePosts } from '../model/useHomePosts';
import type { PostCardVM } from '@/widgets/post-card';
import { HomePostViewer } from './HomePostViewer';

type Props = {
  initialPosts?: PostCardVM[];
  initialNextCursorPostId?: number | null;
  initialPeopleCount?: number | null;
  mode?: 'preview' | 'feed';
  initialViewerId?: string | null;
  initialPostsError?: boolean;
};

export function HomePage({
  initialPosts = [],
  initialNextCursorPostId = null,
  initialPeopleCount = null,
  mode = 'preview',
  initialViewerId,
  initialPostsError = false,
}: Props) {
  const router = useRouter();
  const [isPostOpen, setIsPostOpen] = useState(false);
  const { locale } = useLocale();
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const { data: me } = useMe();
  const viewerId = me === undefined ? undefined : (me?.userId ?? null);
  const personal = mode === 'feed' && typeof viewerId === 'string';
  const initialForViewer = useMemo(() => {
    // A personal snapshot must be validated by a browser request bound to the current session.
    if (mode === 'feed' && initialViewerId !== null) return [];
    if (initialViewerId !== undefined && viewerId === initialViewerId) return initialPosts;
    return mode === 'preview'
      ? initialPosts.map((item) => ({ ...item, isLiked: false, isFollowing: undefined }))
      : [];
  }, [initialViewerId, viewerId, initialPosts, mode]);
  const isFeed = mode === 'feed';
  const postsQuery = useHomePosts(initialForViewer, initialNextCursorPostId, {
    viewerId,
    enabled: isFeed && me !== undefined,
    mode,
    pauseRefresh: isPostOpen,
    initialDataAvailable:
      !personal &&
      !initialPostsError &&
      initialViewerId !== undefined &&
      viewerId === initialViewerId,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = postsQuery;
  const items = useMemo(
    () =>
      personal && !postsQuery.isViewerValidated
        ? []
        : (postsQuery.data?.pages.flatMap((page) => page.items) ?? initialForViewer),
    [personal, initialForViewer, postsQuery.data, postsQuery.isViewerValidated],
  );
  const shouldShowPostSkeleton = postsQuery.isLoading && items.length === 0;

  useEffect(() => {
    if (!isFeed || isPostOpen) return;

    const target = loadMoreRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || !hasNextPage || isFetchingNextPage) {
          return;
        }

        fetchNextPage();
      },
      {
        rootMargin: '300px 0px',
      },
    );

    observer.observe(target);

    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFeed, isFetchingNextPage, isPostOpen]);

  return (
    <>
      <Suspense fallback={null}>
        <HomeQueryBridge />
      </Suspense>
      <Suspense fallback={null}>
        <HomePostViewer
          items={items}
          viewerId={viewerId}
          mode={mode}
          onViewingChange={setIsPostOpen}
        />
      </Suspense>
      <section className={styles.page}>
        <div className={styles.content}>
          <div className={styles.user_count}>
            <PeopleCounter initialCount={initialPeopleCount} />
          </div>

          <main className={styles.main}>
            {isFeed ? (
              <div className={styles.feed_list}>
                {shouldShowPostSkeleton
                  ? Array.from({ length: 4 }).map((_, index) => (
                      <div
                        key={`post-skeleton-${index}`}
                        className={`${styles.post_skeleton} ${styles.post_skeleton_feed}`}
                        aria-hidden
                      />
                    ))
                  : items.map((vm) => {
                      const profilePath = getLocalizedUrl(`/profile/${vm.author.id}`, locale);
                      const href = `?postId=${vm.post.id}`;

                      return (
                        <FeedPostCard
                          key={vm.post.id}
                          vm={vm}
                          profileHref={profilePath}
                          onHover={() => router.prefetch(href)}
                          onOpen={() => {
                            router.push(href, { scroll: false });
                          }}
                        />
                      );
                    })}
              </div>
            ) : (
              <div className={styles.grid}>
                {shouldShowPostSkeleton
                  ? Array.from({ length: 4 }).map((_, index) => (
                      <div
                        key={`post-skeleton-${index}`}
                        className={styles.post_skeleton}
                        aria-hidden
                      />
                    ))
                  : items.map((vm) => {
                      const profilePath = getLocalizedUrl(`/profile/${vm.author.id}`, locale);
                      const href = `?postId=${vm.post.id}`;

                      return (
                        <PostCard
                          key={vm.post.id}
                          vm={vm}
                          profileHref={profilePath}
                          onHover={() => router.prefetch(href)}
                          onOpen={() => {
                            router.push(href, { scroll: false });
                          }}
                        />
                      );
                    })}
              </div>
            )}
            {isFeed && isFetchingNextPage && (
              <div className={styles.load_more}>Loading more posts...</div>
            )}
            {isFeed && hasNextPage && (
              <div ref={loadMoreRef} className={styles.scroll_trigger} aria-hidden />
            )}
          </main>
        </div>
      </section>
    </>
  );
}
