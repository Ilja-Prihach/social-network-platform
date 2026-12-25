'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { discoveryRead, type DiscoveryPage, type FeedTag, type ProfileCandidate } from '@/entities/post';
import { useFollow } from '@/entities/profile';
import { useMe } from '@/features/auth/model/useMe';
import { feedDiscoveryContent, useDiscoveryRequest } from '@/features/feed-discovery';
import { Button } from '@/shared/ui/Button';
import s from './FeedDiscoverySidebar.module.scss';

export function ProfileRecommendation({ candidate }: { candidate: ProfileCandidate }) {
  const { data: me } = useMe();
  const { locale } = useLocale();
  const text = useDictionary(feedDiscoveryContent);
  const follow = useFollow({ profileId: candidate.profileId, isFollowing: candidate.isFollowing, viewer: me });
  return <div className={s.person}>
    <Link href={getLocalizedUrl(`/profile/${candidate.profileId}`, locale)} className={s.person_link}>
      <span className={s.avatar}>{candidate.avatar
        ? <Image src={candidate.avatar} alt="" width={32} height={32} unoptimized />
        : candidate.userName.slice(0, 1)}</span>
      <span className={s.name}>{candidate.userName}</span>
    </Link>
    {me?.profileId !== candidate.profileId && <button type="button" className={s.follow} disabled={me === undefined || follow.isPending} onClick={follow.onToggle}>
      {candidate.isFollowing ? text.unfollow.value : text.follow.value}
    </button>}
  </div>;
}

export function FeedDiscoverySidebar({ onTag }: { onTag: (tag: string) => void }) {
  const { data: me } = useMe();
  const viewer = me === undefined ? undefined : me?.userId ?? null;
  const checked = useDiscoveryRequest(viewer);
  const text = useDictionary(feedDiscoveryContent);
  const recommendations = useInfiniteQuery({
    queryKey: ['discovery-recommendations', 'feed', viewer],
    queryFn: ({ pageParam, signal }) => checked(() => discoveryRead<DiscoveryPage<ProfileCandidate>>(`/api/v1/feed/recommendations?limit=5${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`, viewer ?? null, signal)),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: viewer !== undefined, retry: false,
  });
  const tags = useQuery({
    queryKey: ['discovery-tags', 'feed', viewer],
    queryFn: ({ signal }) => checked(() => discoveryRead<{ items: FeedTag[] }>('/api/v1/feed/tags', viewer ?? null, signal)),
    enabled: viewer !== undefined, retry: false,
  });
  const candidates = [...new Map(recommendations.data?.pages.flatMap((p) => p.items).map((p) => [p.profileId, p]) ?? []).values()];
  return <aside className={s.sidebar}>
    <section className={s.panel} aria-labelledby="feed-recommendations-title">
      <h2 id="feed-recommendations-title">{text.recommendations.value}</h2>
      {recommendations.isPending && <p role="status">{text.loading.value}</p>}
      <div className={s.recommendation_list}>{candidates.map((candidate) => <ProfileRecommendation key={candidate.profileId} candidate={candidate} />)}</div>
      {!recommendations.isPending && !recommendations.isError && candidates.length === 0 && <p>{text.empty.value}</p>}
      {recommendations.isError && <p role="alert">{text.failed.value}</p>}
      {(recommendations.isError || recommendations.hasNextPage) && <Button variant="text" disabled={recommendations.isFetching} onClick={() => void (recommendations.isError ? recommendations.refetch() : recommendations.fetchNextPage())}>
        {recommendations.isError ? text.retry.value : text.more.value}
      </Button>}
    </section>
    <section className={s.panel} aria-labelledby="feed-tags-title">
      <h2 id="feed-tags-title">{text.tags.value}</h2>
      {tags.isPending && <p role="status">{text.loading.value}</p>}
      <div className={s.tag_list}>{tags.data?.items.map(({ tag, postsCount }) => <button type="button" key={tag} className={s.tag} onClick={() => onTag(tag)}><span>#{tag}</span><span>{postsCount}</span></button>)}</div>
      {!tags.isPending && !tags.isError && tags.data?.items.length === 0 && <p>{text.empty.value}</p>}
      {tags.isError && <><p role="alert">{text.failed.value}</p><Button variant="text" onClick={() => void tags.refetch()}>{text.retry.value}</Button></>}
    </section>
  </aside>;
}
