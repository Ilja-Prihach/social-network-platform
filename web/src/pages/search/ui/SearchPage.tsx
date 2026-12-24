'use client';
import { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import { useMe } from '@/features/auth/model/useMe';
import { feedDiscoveryContent, useSearchResults } from '@/features/feed-discovery';
import { mapPublicPostToViewer } from '@/entities/post';
import { ProfileRecommendation } from '@/widgets/feed-discovery';
import { PostRouteViewer } from '@/widgets/post-viewer-modal';
import { Icon } from '@/shared/ui/Icon';
import { Button } from '@/shared/ui/Button';
import s from './SearchPage.module.scss';

function SearchContent() {
  const params = useSearchParams();
  const queryString = params?.toString() ?? '';
  const q = params?.get('q')?.trim() ?? '';
  const rawKind = params?.get('kind');
  const kind = rawKind === 'posts' || rawKind === 'profiles' || rawKind === 'tags' ? rawKind : 'all';
  const [input, setInput] = useState({ url: q, draft: q });
  if (input.url !== q) setInput({ url: q, draft: q });
  const draft = input.url === q ? input.draft : q;
  const typing = draft.trim() !== q;
  const router = useRouter();
  const pathname = usePathname();
  const { locale } = useLocale();
  const text = useDictionary(feedDiscoveryContent);
  const identity = useMe();
  const viewer = identity.data === undefined ? undefined : identity.data?.userId ?? null;
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(queryString); next.set('q', draft.trim()); next.delete('postId'); next.delete('commentId');
      router.replace(`${pathname}?${next}`, { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, pathname, queryString, router, typing]);
  const enabled = !typing && !viewing;
  const posts = useSearchResults(q, 'posts', viewer, enabled && (kind === 'all' || kind === 'posts'));
  const profiles = useSearchResults(q, 'profiles', viewer, enabled && (kind === 'all' || kind === 'profiles'));
  const tags = useSearchResults(q, 'tags', viewer, enabled && (kind === 'all' || kind === 'tags'));
  const postItems = [...new Map(posts.data?.pages.flatMap((p) => p.items).map((p) => [p.id, p]) ?? []).values()];
  const profileItems = [...new Map(profiles.data?.pages.flatMap((p) => p.items).map((p) => [p.profileId, p]) ?? []).values()];
  const tagItems = [...new Map(tags.data?.pages.flatMap((p) => p.items).map((p) => [p.tag, p]) ?? []).values()];
  const open = (id: number) => { const next = new URLSearchParams(queryString); next.set('postId', String(id)); next.delete('commentId'); router.push(`${pathname}?${next}`, { scroll: false }); };
  const selected = postItems.find((p) => String(p.id) === params?.get('postId'));
  const status = (query: typeof posts | typeof profiles | typeof tags, count: number) => <>
    {query.isPending && <p role="status">{text.loading.value}</p>}
    {query.isError && <p role="alert">{text.failed.value}</p>}
    {!query.isPending && !query.isError && count === 0 && <p>{text.empty.value}</p>}
    {(query.hasNextPage || query.isError) && <Button variant="text" disabled={query.isFetching} onClick={() => void (query.isError ? query.refetch() : query.fetchNextPage())}>{query.isError ? text.retry.value : text.more.value}</Button>}
  </>;
  return <section className={s.page}>
    <h1>{text.searchTitle.value}</h1>
    <div className={s.search}><Icon iconId="search-outline" width="20" height="20" /><input type="search" value={draft} maxLength={100} aria-label={text.search.value} placeholder={text.search.value} onChange={(e) => setInput({ url: q, draft: e.target.value })} /></div>
    <nav className={s.tabs} aria-label={text.searchTitle.value}>{(['all', 'profiles', 'posts', 'tags'] as const).map((value) => <button key={value} type="button" aria-current={kind === value ? 'page' : undefined} onClick={() => { const next = new URLSearchParams(queryString); next.set('kind', value); next.delete('postId'); next.delete('commentId'); router.push(`${pathname}?${next}`, { scroll: false }); }}>{text[value].value}</button>)}</nav>
    {identity.isError ? <><p role="alert">{text.failed.value}</p><Button onClick={() => void identity.refetch()}>{text.retry.value}</Button></> : Array.from(q).length < 2 ? <p>{text.minQuery.value}</p> : typing ? <p role="status">{text.loading.value}</p> : <>
      {(kind === 'all' || kind === 'profiles') && <section className={s.group}><h2>{text.profiles.value}</h2><div className={s.profiles}>{profileItems.map((candidate) => <ProfileRecommendation key={candidate.profileId} candidate={candidate} />)}</div>{status(profiles, profileItems.length)}</section>}
      {(kind === 'all' || kind === 'posts') && <section className={s.group}><h2>{text.posts.value}</h2><div className={s.grid}>{postItems.map((post) => <button className={s.tile} type="button" key={post.id} onClick={() => open(post.id)} aria-label={post.description || post.userName}>{post.images[0] ? <Image src={post.images[0].url} alt={post.description} fill sizes="(max-width: 640px) 45vw, 260px" unoptimized /> : <span>{post.description}</span>}</button>)}</div>{status(posts, postItems.length)}</section>}
      {(kind === 'all' || kind === 'tags') && <section className={s.group}><h2>{text.tags.value}</h2><div className={s.tags}>{tagItems.map((tag) => <Link key={tag.tag} href={getLocalizedUrl(`/feed?tag=${encodeURIComponent(tag.tag)}`, locale)}>#{tag.tag} <span>{tag.postsCount}</span></Link>)}</div>{status(tags, tagItems.length)}</section>}
    </>}
    <PostRouteViewer source={selected ? mapPublicPostToViewer(selected) : undefined} viewerId={viewer} mode="feed" onViewingChange={setViewing} />
  </section>;
}
export function SearchPage() { return <Suspense fallback={null}><SearchContent /></Suspense>; }
