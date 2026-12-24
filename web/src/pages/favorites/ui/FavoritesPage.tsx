'use client';
import { Suspense, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { getSavedPosts, mapPublicPostToViewer } from '@/entities/post';
import { useMe } from '@/features/auth/model/useMe';
import { feedDiscoveryContent, useDiscoveryRequest } from '@/features/feed-discovery';
import { FeedPostCard, mapPublicPostsToPostCardVM } from '@/widgets/post-card';
import { PostRouteViewer } from '@/widgets/post-viewer-modal';
import { Button } from '@/shared/ui/Button';
import s from './FavoritesPage.module.scss';

function FavoritesContent() {
  const identity = useMe();
  const viewer = identity.data === undefined ? undefined : identity.data?.userId ?? null;
  const checked = useDiscoveryRequest(viewer);
  const client = useQueryClient();
  const text = useDictionary(feedDiscoveryContent);
  const router = useRouter();
  const params = useSearchParams();
  const { locale } = useLocale();
  const [viewing, setViewing] = useState(false);
  const queryKey = ['saved-posts', 'feed', viewer];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => checked(() => getSavedPosts(pageParam, viewer!, signal)),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: typeof viewer === 'string' && !viewing,
    retry: false,
  });
  const posts = [...new Map(query.data?.pages.flatMap((p) => p.items).map((p) => [p.id, p]) ?? []).values()];
  const items = mapPublicPostsToPostCardVM(posts);
  const selected = posts.find((p) => String(p.id) === params?.get('postId'));
  return <section className={s.page}>
    <h1>{text.favorites.value}</h1>
    {identity.isError ? <><p role="alert">{text.failed.value}</p><Button onClick={() => void identity.refetch()}>{text.retry.value}</Button></> : viewer === null ? <Button href="/sign-in">{text.signIn.value}</Button> : viewer === undefined || query.isPending ? <p role="status">{text.loading.value}</p> : <>
      <div className={s.list}>{items.map((vm) => <FeedPostCard key={vm.post.id} vm={vm} profileHref={getLocalizedUrl(`/profile/${vm.author.id}`, locale)} onOpen={() => { const next = new URLSearchParams(params?.toString()); next.set('postId', vm.post.id); next.delete('commentId'); router.push(`?${next}`, { scroll: false }); }} />)}</div>
      {query.isError && <><p role="alert">{text.failed.value}</p><Button onClick={() => void client.resetQueries({ queryKey, exact: true })}>{text.retry.value}</Button></>}
      {!query.isError && items.length === 0 && <p>{text.empty.value}</p>}
      {query.hasNextPage && <Button variant="text" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>{text.more.value}</Button>}
    </>}
    <PostRouteViewer source={selected ? mapPublicPostToViewer(selected) : undefined} viewerId={viewer} mode="feed" onViewingChange={setViewing} />
  </section>;
}
export function FavoritesPage() { return <Suspense fallback={null}><FavoritesContent /></Suspense>; }
