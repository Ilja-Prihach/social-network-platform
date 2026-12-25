'use client';
import { useSearchParams } from 'next/navigation';
import type { PostCardVM } from '@/widgets/post-card';
import { PostRouteViewer } from '@/widgets/post-viewer-modal';
import { mapPostCardVmToViewerPost } from '../model/mapPostCardVmToViewerPost';
export function HomePostViewer({ items, ...props }: { items: PostCardVM[]; viewerId: string | null | undefined; mode: 'feed' | 'preview'; onViewingChange: (open: boolean) => void }) {
  const params = useSearchParams();
  const source = items.find((p) => p.post.id === params?.get('postId'));
  return <PostRouteViewer {...props} source={source ? mapPostCardVmToViewerPost(source) : undefined} />;
}
