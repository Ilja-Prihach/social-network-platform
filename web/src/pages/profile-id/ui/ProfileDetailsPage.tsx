import { notFound } from 'next/navigation';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import type { MeResponse } from '@/entities/user/api/me';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { serverApi } from '@/shared/api/server/serverApi';
import { isApiError } from '@/shared/api/types';
import { OwnProfile } from './OwnProfile';
import { getPublicPostServer } from '@/entities/post/api/postApi.server';
import type { PostViewerPost } from '@/entities/post';

type ProfileDetailsPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function ProfileDetailsPage({ params, searchParams }: ProfileDetailsPageProps) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 2_147_483_647) notFound();
  const profileId = Number(id);

  let me: MeResponse | null;
  try {
    me = await getMeServerSafe();
  } catch {
    return <ProfileLoadError />;
  }

  if (me && me.profileId !== profileId) {
    let missing = false;
    try {
      await serverApi<void>(`/api/v1/profiles/${profileId}`, { session: true, method: 'HEAD' });
    } catch (error) {
      if (isApiError(error) && error.status === 404) missing = true;
      else if (isApiError(error) && error.status === 401) me = null;
      else return <ProfileLoadError />;
    }
    if (missing) notFound();
  }

  const rawPostId = (await searchParams)?.postId;
  const postId = Array.isArray(rawPostId) ? rawPostId[0] : rawPostId;
  let initialPost: PostViewerPost | null = null;
  let initialPostError = false;
  if (me?.profileId === profileId && postId) {
    if (/^[1-9]\d*$/.test(postId) && Number.isSafeInteger(Number(postId))) {
      try {
        initialPost = await getPublicPostServer(Number(postId));
        initialPostError = initialPost === null;
      } catch {
        initialPostError = true;
      }
    } else {
      initialPostError = true;
    }
  }
  return (
    <OwnProfile
      profileId={profileId}
      initialMe={me}
      initialPost={initialPost}
      initialPostError={initialPostError}
    />
  );
}
