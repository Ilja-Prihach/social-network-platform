'use client';

import Image from 'next/image';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  getProfileFollows,
  usePublicProfileQuery,
  type FollowListKind,
  type FollowViewer,
  type PublicProfile,
  type ProfileAvatar,
} from '@/entities/profile';
import { useMe } from '@/features/auth/model/useMe';
import type { MeResponse } from '@/entities/user/api/me';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { isApiError } from '@/shared/api/types';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import content from '../profile-follow-list.content';
import styles from './ProfileFollowsPage.module.scss';

type Props = {
  profileId: number;
  kind: FollowListKind;
  initialMe: MeResponse | null;
  initialProfile?: PublicProfile;
};

export function ProfileFollowsPageClient({ profileId, kind, initialMe, initialProfile }: Props) {
  const { data: me, isError } = useMe();
  const text = useDictionary(content);
  const viewer = me === undefined ? initialMe : me;
  if (isError) return <ProfileLoadError />;
  if (!viewer)
    return (
      <section className={styles.page}>
        <div className={styles.content}>
          <h1 className={styles.title}>{text.signInRequired.value}</h1>
          <Button href="/sign-in">{text.signIn.value}</Button>
        </div>
      </section>
    );
  return (
    <FollowListContent
      key={`${viewer.userId}:${profileId}:${kind}`}
      profileId={profileId}
      kind={kind}
      viewer={viewer}
      initialProfile={viewer.userId === initialMe?.userId ? initialProfile : undefined}
    />
  );
}

function FollowListContent({
  profileId,
  kind,
  viewer,
  initialProfile,
}: {
  profileId: number;
  kind: FollowListKind;
  viewer: FollowViewer;
  initialProfile?: PublicProfile;
}) {
  const text = useDictionary(content);
  const { locale } = useLocale();
  const profile = usePublicProfileQuery(profileId, viewer.userId, initialProfile, { staleTime: 0 });
  const queryClient = useQueryClient();
  const queryKey = ['profile-follows', profileId, viewer.userId, kind];
  const sameAccount = () => {
    const current = queryClient.getQueryData<FollowViewer | null>(['me']);
    return current === undefined || current?.userId === viewer.userId;
  };
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      if (!sameAccount()) throw { status: 409, data: null };
      try {
        const page = await getProfileFollows(profileId, kind, pageParam, signal);
        if (!sameAccount()) throw { status: 409, data: null };
        return page;
      } catch (error) {
        if (isApiError(error) && error.status === 401 && sameAccount())
          void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        throw error;
      }
    },
    getNextPageParam: (page) => page.nextCursor,
    enabled: sameAccount(),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const items = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const unavailable = [query.error, profile.error].some(
    (error) => isApiError(error) && error.status === 404,
  );
  const formatCount = (value?: number) =>
    value === undefined ? '—' : new Intl.NumberFormat(locale).format(value);
  const reload = () => {
    void queryClient.resetQueries({ queryKey, exact: true });
    void profile.refetch();
  };
  const href = (path: string) => getLocalizedUrl(path, locale);

  return (
    <section className={styles.page}>
      <div className={styles.content}>
        <Link href={href(`/profile/${profileId}`)} className={styles.back}>
          <Icon iconId="arrow-back-outline" />
          <span>{text.back.value}</span>
        </Link>
        <header className={styles.header}>
          <div>
            <h1 className={styles.title}>{text[kind].value}</h1>
            {profile.data && !profile.isError && (
              <Link href={href(`/profile/${profileId}`)} className={styles.owner}>
                <Avatar avatar={profile.data.avatars[0]} size={28} />
                <span>{profile.data.userName}</span>
              </Link>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={query.isFetching || profile.isFetching}
            onClick={reload}
          >
            {text.reload.value}
          </Button>
        </header>
        <div className={styles.panel}>
          <nav
            className={styles.tabs}
            aria-label={`${text.followers.value} / ${text.following.value}`}
          >
            {(['followers', 'following'] as const).map((tab) => (
              <Link
                key={tab}
                href={href(`/profile/${profileId}/${tab}`)}
                className={styles.tab}
                aria-current={tab === kind ? 'page' : undefined}
              >
                <span>{text[tab].value}</span>
                <span className={styles.count}>
                  {formatCount(profile.isError ? undefined : profile.data?.userMetadata[tab])}
                </span>
              </Link>
            ))}
          </nav>
          <div aria-busy={query.isFetching}>
            {unavailable || profile.isError ? (
              <div className={styles.state} role="alert">
                <p>{unavailable ? text.unavailable.value : text.failed.value}</p>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={query.isFetching || profile.isFetching}
                  onClick={reload}
                >
                  {text.retry.value}
                </Button>
              </div>
            ) : (
              <>
                {query.isPending && (
                  <div className={styles.state} role="status">
                    {text.loading.value}
                  </div>
                )}
                {query.isSuccess && !items.length && (
                  <div className={styles.state} role="status">
                    <span className={styles.empty_icon} aria-hidden>
                      <Icon iconId="person-outline" width="32" height="32" />
                    </span>
                    <p>{text.empty.value}</p>
                  </div>
                )}
                <ul className={styles.list}>
                  {items.map((item) => (
                    <li key={item.id}>
                      <Link href={href(`/profile/${item.id}`)} className={styles.profile}>
                        <Avatar avatar={item.avatars[0]} size={48} />
                        <span className={styles.person}>
                          <span className={styles.username}>{item.userName}</span>
                          <span className={styles.hint}>{text.view.value}</span>
                        </span>
                        <span className={styles.arrow} aria-hidden>
                          →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {query.isError && (
                  <div className={styles.state} role="alert">
                    <p>{text.failed.value}</p>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={query.isFetching}
                      onClick={() =>
                        void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
                      }
                    >
                      {text.retry.value}
                    </Button>
                  </div>
                )}
                {query.hasNextPage && !query.isError && (
                  <div className={styles.footer}>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={query.isFetching}
                      onClick={() => void query.fetchNextPage()}
                    >
                      {query.isFetchingNextPage ? text.loading.value : text.more.value}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Avatar({ avatar, size }: { avatar?: ProfileAvatar; size: number }) {
  return (
    <span className={styles.avatar} style={{ width: size, height: size }} aria-hidden>
      {avatar ? (
        <Image unoptimized src={avatar.url} width={size} height={size} alt="" />
      ) : (
        <Icon iconId="person-outline" width={String(size / 2)} height={String(size / 2)} />
      )}
    </span>
  );
}
