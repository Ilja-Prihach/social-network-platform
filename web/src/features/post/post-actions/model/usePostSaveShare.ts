'use client';
import { useState } from 'react';
import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { setPostSaved, type PostViewerPost } from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import content from './post-save-share.content';

type SaveVariables = { source: PostViewerPost; actor: string; saved: boolean };
export function usePostSaveShare(post: PostViewerPost | null, viewer: string | null | undefined) {
  const client = useQueryClient();
  const router = useRouter();
  const { locale } = useLocale();
  const text = useDictionary(content);
  const [confirmed, setConfirmed] = useState<{ source: PostViewerPost; actor: string; saved: boolean } | null>(null);
  const isSaved = confirmed?.source === post && confirmed?.actor === viewer ? confirmed.saved : Boolean(post?.isSaved);
  const same = (actor: string) => client.getQueryData<MeResponse | null>(['me'])?.userId === actor;
  const mutation = useMutation<{ isSaved: boolean }, ApiError, SaveVariables>({
    mutationKey: ['post-save', post?.id, viewer],
    mutationFn: ({ source, actor, saved }) => {
      if (!same(actor)) return Promise.reject({ status: 409, data: null });
      return setPostSaved(source.id, saved, actor);
    },
    onSuccess: async (result, { source, actor }) => {
      if (!same(actor)) return;
      setConfirmed({ source, actor, saved: result.isSaved });
      await client.cancelQueries({ predicate: (q) => ['home-posts', 'home-post', 'profile-posts', 'saved-posts', 'discovery-search'].includes(String(q.queryKey[0])) && q.queryKey[2] === actor });
      if (!same(actor)) return;
      client.setQueriesData<PostViewerPost>({ queryKey: ['home-post', source.id, actor], exact: true }, (data) => data && { ...data, ...result });
      client.setQueriesData<InfiniteData<{ items: { post: { id: string }; isSaved?: boolean }[] }>>({ queryKey: ['home-posts'], predicate: (q) => q.queryKey[2] === actor }, (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((item) => item.post.id === source.id ? { ...item, ...result } : item) })) });
      client.setQueriesData<InfiniteData<{ items: { id: string; isSaved?: boolean }[] }>>({ queryKey: ['profile-posts'], predicate: (q) => q.queryKey[2] === actor }, (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((item) => item.id === source.id ? { ...item, ...result } : item) })) });
      await client.invalidateQueries({ predicate: (q) => ['saved-posts', 'discovery-search'].includes(String(q.queryKey[0])) && q.queryKey[2] === actor });
    },
    onError: (error, { actor }) => {
      if (!same(actor)) return;
      if (error.status === 401 || error.status === 409) void client.resetQueries({ queryKey: ['me'], exact: true });
      showAlert(text.failed.value, 'error');
    },
  });
  return {
    isSaved, isSavePending: mutation.isPending,
    onSave: () => {
      if (!post || viewer === undefined || mutation.isPending) return;
      if (!viewer) { router.push(getLocalizedUrl('/sign-in', locale)); return; }
      if (same(viewer)) mutation.mutate({ source: post, actor: viewer, saved: !isSaved });
    },
    onShare: async () => {
      if (!post) return;
      const url = new URL(getLocalizedUrl(`/feed?postId=${encodeURIComponent(post.id)}`, locale), window.location.origin).href;
      try {
        if (navigator.share) await navigator.share({ url });
        else { await navigator.clipboard.writeText(url); showAlert(text.copied.value, 'success'); }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) showAlert(text.failed.value, 'error');
      }
    },
  };
}
