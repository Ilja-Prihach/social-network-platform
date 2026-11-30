import { notFound } from 'next/navigation';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import type { MeResponse } from '@/entities/user/api/me';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { serverApi } from '@/shared/api/server/serverApi';
import { isApiError } from '@/shared/api/types';
import { OwnProfile } from './OwnProfile';

type ProfileDetailsPageProps = {
  params: Promise<{ id: string }>;
};

export async function ProfileDetailsPage({ params }: ProfileDetailsPageProps) {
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

  return <OwnProfile profileId={profileId} initialMe={me} />;
}
