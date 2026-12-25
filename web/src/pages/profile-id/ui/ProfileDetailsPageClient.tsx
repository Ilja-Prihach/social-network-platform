'use client';

import { useEffect, useMemo, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import profileDetailsContent from '../profile-details.content';
import styles from './ProfileDetailsPage.module.scss';
import {
  usePublicProfileQuery,
  useProfilePostsInfiniteQuery,
  type ProfileAvatar,
  type ProfilePostsPage,
  type PublicProfile,
  type MyProfile,
} from '@/entities/profile';
import type { MeResponse } from '@/entities/user/api/me';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { usePostViewer } from '@/features/post/open-post-viewer';
import { mapProfilePostToViewerPost } from '../model/mapProfilePostToViewerPost';
import { ProfileHeader, ProfileHeaderSkeleton } from '@/widgets/profile-header';
import { PostMediaCarousel } from '@/entities/post';
import { PostViewerModal } from '@/widgets/post-viewer-modal';
import type { PostViewerPost } from '@/entities/post';

const pickProfileAvatar = (avatars?: ProfileAvatar[]) => {
  if (!avatars?.length) return undefined;
  return avatars.find((avatar) => avatar.width === 192)?.url ?? avatars[0].url ?? undefined;
};

export type OwnProfileState =
  { status: 'pending' | 'error' } | { status: 'success'; data: MyProfile };

type ProfileDetailsPageClientProps = {
  profileId: number;
  viewer: MeResponse;
  initialProfile?: PublicProfile;
  ownProfile?: OwnProfileState;
  initialPostsPage?: ProfilePostsPage;
  initialPost?: PostViewerPost | null;
  initialPostError?: boolean;
};

export function ProfileDetailsPageClient({
  profileId,
  viewer: visitor,
  initialProfile,
  ownProfile,
  initialPostsPage,
  initialPost,
  initialPostError,
}: ProfileDetailsPageClientProps) {
  const content = useDictionary(profileDetailsContent);
  const router = useRouter();
  const { locale } = useLocale();
  const pathname = usePathname();
  const safePathname = pathname ?? `/profile/${profileId}`;
  const searchParams = useSearchParams();
  const selectedPostIdFromUrl = searchParams?.get('postId');
  const fromHome = searchParams?.get('from') === 'home';
  const homePath = getLocalizedUrl('/', locale);
  const pendingOpenRef = useRef<string | null>(null);
  const pendingCloseRef = useRef(false);
  const profileQuery = usePublicProfileQuery(
    ownProfile ? null : profileId,
    visitor.userId,
    initialProfile,
  );
  const postsQuery = useProfilePostsInfiniteQuery(
    profileId,
    Boolean(ownProfile || profileQuery.data) && !profileQuery.isError,
    initialPostsPage,
    visitor.userId,
  );

  const currentProfileId = visitor.profileId;
  const isOwner = currentProfileId === profileId;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = postsQuery;

  const posts = useMemo(
    () => postsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [postsQuery.data],
  );

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const maybeLoadMore = () => {
      if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;

      const distanceToBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceToBottom <= 260) {
        fetchNextPage();
      }
    };

    const raf = requestAnimationFrame(maybeLoadMore);
    container.addEventListener('scroll', maybeLoadMore, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      container.removeEventListener('scroll', maybeLoadMore);
    };
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError, posts.length]);

  const publicProfile = profileQuery.isError ? undefined : profileQuery.data;
  const profile = ownProfile
    ? ownProfile.status === 'success'
      ? ownProfile.data
      : undefined
    : publicProfile;
  const headerProfile =
    profile && ownProfile
      ? {
          ...profile,
          userMetadata: {
            ...profile.userMetadata,
            publications: postsQuery.data?.pages[0]?.totalCount,
          },
        }
      : profile;
  const avatarUrl = pickProfileAvatar(profile?.avatars);
  const viewer = usePostViewer<ProfilePostsPage['items'][number]>({
    items: posts,
    currentUserId: currentProfileId,
    getId: (item) => item.id,
    mapToPost: mapProfilePostToViewerPost,
    getAuthorId: () => profileId,
    getIsFriendPost: () => Boolean(publicProfile?.isFollowing && publicProfile?.isFollowedBy),
  });

  const modalPost = useMemo(() => {
    if (selectedPostIdFromUrl && initialPost && initialPost.id === selectedPostIdFromUrl) {
      const current = posts.find((post) => post.id === initialPost.id);
      return current
        ? {
            ...initialPost,
            isFollowing: current.isFollowing,
            likesCount: current.likesCount,
            commentsCount: current.commentsCount,
            isLiked: current.isLiked,
            isSaved: current.isSaved,
            likesAvatars: current.likesAvatars,
            likesUserName: current.likesUserName,
          }
        : initialPost;
    }
    return viewer.selectedPost;
  }, [selectedPostIdFromUrl, initialPost, posts, viewer.selectedPost]);

  const modalIsOwner =
    modalPost && initialPost && modalPost.id === initialPost.id
      ? isOwner &&
        (initialPost.ownerId === profileId || posts.some((post) => post.id === initialPost.id))
      : viewer.isOwner;

  const modalIsFriendPost =
    modalPost && initialPost && modalPost.id === initialPost.id
      ? Boolean(publicProfile?.isFollowing && publicProfile?.isFollowedBy)
      : viewer.isFriendPost;

  const { openPost, closePost } = viewer;
  const viewerPostId = viewer.selectedPost?.id;
  useEffect(() => {
    if (pendingCloseRef.current) {
      if (!selectedPostIdFromUrl) {
        pendingCloseRef.current = false;
      }
      return;
    }

    if (!selectedPostIdFromUrl) {
      if (pendingOpenRef.current) return;
      if (viewerPostId) closePost();
      return;
    }

    if (pendingOpenRef.current === selectedPostIdFromUrl) {
      pendingOpenRef.current = null;
    }

    if (viewerPostId !== selectedPostIdFromUrl) {
      openPost(selectedPostIdFromUrl);
    }
  }, [selectedPostIdFromUrl, openPost, closePost, viewerPostId]);

  const isOwnView = ownProfile !== undefined;
  useEffect(() => {
    if (!isOwnView && profileQuery.error?.status === 404) router.refresh();
  }, [isOwnView, profileQuery.error?.status, router]);

  if (!isOwnView && profileQuery.isError) {
    return (
      <section className={styles.page}>
        <div className={styles.main}>
          <div className={styles.content}>
            <div className={styles.state}>
              <ProfileLoadError />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <div className={styles.layout}>
        <main ref={scrollContainerRef} className={styles.main}>
          <div className={styles.content}>
            {(ownProfile?.status === 'error' || (!ownProfile && profileQuery.isError)) &&
              !profile && (
                <div role="alert" className={styles.state}>
                  {content.profileError}
                </div>
              )}

            {(ownProfile?.status === 'pending' || (!ownProfile && profileQuery.isPending)) && (
              <>
                <ProfileHeaderSkeleton />
                <div role="status" className={styles.state}>
                  {content.profileLoading}
                </div>
              </>
            )}

            {profile && (
              <ProfileHeader
                viewer={visitor}
                profile={headerProfile!}
                avatarUrl={avatarUrl}
                isOwner={isOwner}
              />
            )}

            <div className={styles.posts_grid}>
              {posts.map((post) => (
                <article key={post.id} className={styles.post_item}>
                  <div
                    role="button"
                    tabIndex={0}
                    className={styles.post_open}
                    onClick={() => {
                      pendingOpenRef.current = post.id;
                      pendingCloseRef.current = false;
                      viewer.openPost(post.id);
                      const next = new URLSearchParams(searchParams?.toString());
                      next.set('postId', post.id);
                      router.replace(`${safePathname}?${next.toString()}`);
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.target !== event.currentTarget ||
                        (event.key !== 'Enter' && event.key !== ' ')
                      )
                        return;
                      event.preventDefault();
                      if (event.repeat) return;
                      pendingOpenRef.current = post.id;
                      pendingCloseRef.current = false;
                      viewer.openPost(post.id);
                      const next = new URLSearchParams(searchParams?.toString());
                      next.set('postId', post.id);
                      router.replace(`${safePathname}?${next.toString()}`);
                    }}
                    aria-label={content.openPostLabel.value.replace(
                      '{userName}',
                      () => post.userName,
                    )}
                  >
                    <div className={styles.post_media}>
                      <PostMediaCarousel media={post.media} />
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {postsQuery.isPending && (
              <div role="status" className={styles.state}>
                {content.postsLoading}
              </div>
            )}
            {postsQuery.isError && (
              <div role="alert" className={styles.state}>
                {content.postsError}
              </div>
            )}
            {selectedPostIdFromUrl &&
              !modalPost &&
              (initialPostError || postsQuery.isError || postsQuery.isSuccess) && (
                <div role="alert" className={styles.state}>
                  {content.postError}
                </div>
              )}
            {postsQuery.isSuccess && posts.length === 0 && (
              <div className={styles.state}>{content.postsEmpty}</div>
            )}
            {postsQuery.isFetchingNextPage && (
              <div role="status" className={styles.loading_more}>
                {content.postsLoadingMore}
              </div>
            )}
          </div>
          <div className={styles.scroll_trigger} />
        </main>
      </div>
      <PostViewerModal
        post={modalPost}
        isOwner={modalIsOwner}
        isFriendPost={modalIsFriendPost}
        onClose={() => {
          if (fromHome) {
            router.replace(homePath);
            return;
          }
          pendingCloseRef.current = true;
          pendingOpenRef.current = null;
          viewer.closePost();
          const next = new URLSearchParams(searchParams?.toString());
          next.delete('postId');
          next.delete('from');
          const nextQuery = next.toString();
          router.replace(nextQuery ? `${safePathname}?${nextQuery}` : safePathname);
        }}
      />
    </section>
  );
}
