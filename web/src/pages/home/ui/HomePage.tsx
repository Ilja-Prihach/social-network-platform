'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import styles from './HomePage.module.scss';
import { FeedPostCard, PostCard } from '@/widgets/post-card';
import { FeedDiscoverySidebar } from '@/widgets/feed-discovery';
import { feedDiscoveryContent } from '@/features/feed-discovery';
import { Icon } from '@/shared/ui/Icon';
import type { FeedTab } from '@/entities/post';
import { PeopleCounter } from '@/widgets/people-counter';
import { useMe } from '@/features/auth/model/useMe';
import { HomeQueryBridge } from './HomeQueryBridge';
import { useHomePosts } from '../model/useHomePosts';
import { useFeedToolbar } from '../model/useFeedToolbar';
import type { PostCardVM } from '@/widgets/post-card';
import { HomePostViewer } from './HomePostViewer';
import { Button } from '@/shared/ui/Button';
import { isApiError } from '@/shared/api/types';
import content from '../home.content';

type Props = {
  initialPosts?: PostCardVM[];
  initialNextCursorPostId?: number | null;
  initialPeopleCount?: number | null;
  mode?: 'preview' | 'feed';
  initialViewerId?: string | null;
  initialPostsError?: boolean;
};

function HomePageContent({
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
  const text = useDictionary(content);
  const discoveryText = useDictionary(feedDiscoveryContent);
  const params = useSearchParams();
  const pathname = usePathname();
  const rawTab = params?.get('tab');
  const tab: FeedTab = rawTab === 'following' || rawTab === 'popular' ? rawTab : 'for-you';
  const tag = params?.get('tag') ?? null;
  const setFilter = (key: 'tab' | 'tag', value: string | null) => {
    const next = new URLSearchParams(params?.toString());
    next.delete('postId'); next.delete('commentId');
    if (value) next.set(key, value); else next.delete(key);
    router.push(`${pathname}?${next}`, { scroll: false });
  };
  const contentRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  useFeedToolbar(contentRef, toolbarRef, mode === 'feed' && !isPostOpen);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const identity = useMe();
  const me = identity.data;
  const viewerId = me === undefined ? undefined : (me?.userId ?? null);
  const personal = mode === 'feed' && typeof viewerId === 'string';
  const initialForViewer = useMemo(() => {
    // A personal snapshot must be validated by a browser request bound to the current session.
    if (mode === 'feed') return [];
    if (initialViewerId !== undefined && viewerId === initialViewerId) return initialPosts;
    return mode === 'preview'
      ? initialPosts.map((item) => ({ ...item, isLiked: false, isFollowing: undefined }))
      : [];
  }, [initialViewerId, viewerId, initialPosts, mode]);
  const isFeed = mode === 'feed';
  const postsQuery = useHomePosts(initialForViewer, initialNextCursorPostId, {
    viewerId,
    enabled: isFeed && me !== undefined && !(tab === 'following' && me === null),
    discovery: isFeed ? { tab, tag } : undefined,
    mode,
    pauseRefresh: isPostOpen,
    initialDataAvailable:
      !isFeed && !personal &&
      !initialPostsError &&
      initialViewerId !== undefined &&
      viewerId === initialViewerId,
  });
  const {
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    data: postsData,
    isFetching: fetchingPosts,
    isError: postsFailed,
    isViewerValidated,
    refetch: refetchPosts,
  } = postsQuery;
  const items = useMemo(
    () =>
      personal && !postsQuery.isViewerValidated
        ? []
        : [...new Map((postsQuery.data?.pages.flatMap((page) => page.items) ?? initialForViewer).map((item) => [item.post.id, item])).values()],
    [personal, initialForViewer, postsQuery.data, postsQuery.isViewerValidated],
  );
  const sessionFailed = isFeed && viewerId === undefined && identity.isError;
  const failed = sessionFailed || (isFeed ? postsQuery.isError : initialPostsError);
  const cursorChanged =
    isApiError<{ error?: { code?: string } }>(postsQuery.error) &&
    postsQuery.error.data?.error?.code === 'INVALID_CURSOR';
  const waitingForPosts =
    isFeed &&
    (viewerId === undefined ||
      postsQuery.isPending ||
      !postsQuery.data?.pages.length ||
      (personal && !postsQuery.isViewerValidated));
  const loading = items.length === 0 && !failed && (waitingForPosts || postsQuery.isFetching);
  const empty = items.length === 0 && !failed && !loading;
  const end = isFeed && items.length > 0 && !failed && !postsQuery.isFetching && !hasNextPage;
  const shouldShowPostSkeleton = loading;
  const retry = async () => {
    if (sessionFailed) await identity.refetch();
    else if (!isFeed) router.refresh();
    else if (cursorChanged || items.length === 0) await postsQuery.restart();
    else if (postsQuery.isFetchNextPageError) await fetchNextPage();
    else await postsQuery.refetch();
  };

  useEffect(() => {
    if (!isFeed || isPostOpen || viewerId === undefined || fetchingPosts || postsFailed || (tab === 'following' && !viewerId)) return;
    if (!postsData?.pages.length || (personal && !isViewerValidated)) void refetchPosts();
  }, [
    isFeed,
    isPostOpen,
    tab,
    viewerId,
    personal,
    postsData,
    fetchingPosts,
    postsFailed,
    isViewerValidated,
    refetchPosts,
  ]);

  useEffect(() => {
    if (!isFeed || isPostOpen) return;

    const target = loadMoreRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          !entry?.isIntersecting ||
          !hasNextPage ||
          isFetchingNextPage ||
          postsQuery.isFetching ||
          postsQuery.isError
        ) {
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
  }, [
    fetchNextPage,
    hasNextPage,
    isFeed,
    isFetchingNextPage,
    isPostOpen,
    postsQuery.isFetching,
    postsQuery.isError,
  ]);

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
        <div ref={contentRef} className={styles.content} data-feed-toolbar-visible="true">
          <div ref={toolbarRef} className={isFeed ? styles.toolbar : undefined}>
          <header className={styles.heading}>
            <div className={styles.heading_title}>
              <h1 className={styles.title}>{text.feedTitle.value}</h1>
              <div className={styles.user_count}><PeopleCounter compact initialCount={initialPeopleCount} /></div>
            </div>
            <form className={styles.search} role="search" onSubmit={(event) => {
              event.preventDefault();
              const q = String(new FormData(event.currentTarget).get('q') ?? '').trim();
              router.push(getLocalizedUrl(`/search?q=${encodeURIComponent(q)}`, locale));
            }}>
              <button type="submit" aria-label={discoveryText.searchTitle.value}><Icon iconId="search-outline" width="18" height="18" /></button>
              <input name="q" type="search" maxLength={100} placeholder={discoveryText.search.value} aria-label={discoveryText.search.value} />
            </form>
          </header>
          {isFeed && <nav className={styles.tabs} aria-label={text.feedTitle.value}>
            {(['for-you', 'following', 'popular'] as const).map((value) => <button key={value} type="button" aria-current={tab === value ? 'page' : undefined} onClick={() => setFilter('tab', value)}>
              {value === 'for-you' ? discoveryText.forYou.value : value === 'following' ? discoveryText.following.value : discoveryText.popular.value}
            </button>)}
          </nav>}
          {tag && <button className={styles.tag_filter} type="button" onClick={() => setFilter('tag', null)}>#{tag} · {discoveryText.clearTag.value}</button>}
          </div>
          <div className={styles.layout}>
          {isFeed && <FeedDiscoverySidebar onTag={(value) => setFilter('tag', value)} />}
          <div className={styles.feed_column}>

          <main className={styles.main}>
            {isFeed && tab === 'following' && me === null ? <div className={styles.load_more}><Button href="/sign-in">{discoveryText.signIn.value}</Button></div> : isFeed ? (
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
                      const next = new URLSearchParams(params?.toString()); next.set('postId', vm.post.id); next.delete('commentId');
                      const href = `?${next}`;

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
                      const next = new URLSearchParams(params?.toString()); next.set('postId', vm.post.id); next.delete('commentId');
                      const href = `?${next}`;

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
            {loading && !(tab === 'following' && me === null) && (
              <div className={styles.load_more} role="status">
                {text.feedLoading.value}
              </div>
            )}
            {empty && (
              <div className={styles.load_more} role="status">
                {text.feedEmpty.value}
              </div>
            )}
            {failed && (
              <div className={styles.load_more} role="alert">
                <p>
                  {sessionFailed
                    ? text.feedSessionFailed.value
                    : cursorChanged
                      ? text.feedCursorChanged.value
                      : postsQuery.isFetchNextPageError
                        ? text.feedMoreFailed.value
                        : text.feedFailed.value}
                </p>
                <Button
                  variant="secondary"
                  onClick={retry}
                  disabled={postsQuery.isFetching || identity.isFetching}
                >
                  {cursorChanged ? text.feedReload.value : text.feedRetry.value}
                </Button>
              </div>
            )}
            {isFeed && isFetchingNextPage && (
              <div className={styles.load_more} role="status">
                {text.feedMoreLoading.value}
              </div>
            )}
            {end && (
              <div className={styles.load_more} role="status">
                {text.feedEnd.value}
              </div>
            )}
            {isFeed && hasNextPage && !postsQuery.isError && (
              <div ref={loadMoreRef} className={styles.scroll_trigger} aria-hidden />
            )}
          </main>
          </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function HomePage(props: Props) {
  return <Suspense fallback={null}><HomePageContent {...props} /></Suspense>;
}
