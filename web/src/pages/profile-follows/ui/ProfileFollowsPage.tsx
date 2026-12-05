import { notFound } from 'next/navigation';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import type { MeResponse } from '@/entities/user/api/me';
import { getPublicProfileServer } from '@/entities/profile/api/profileApi.server';
import type { PublicProfile } from '@/entities/profile';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { isApiError } from '@/shared/api/types';
import { ProfileFollowsPageClient } from './ProfileFollowsPageClient';

type Props = { params: Promise<{ id: string; kind: string }> };

export async function ProfileFollowsPage({ params }: Props) {
  const { id, kind } = await params;
  if (
    !/^[1-9]\d*$/.test(id) ||
    Number(id) > 2147483647 ||
    (kind !== 'followers' && kind !== 'following')
  )
    notFound();
  const profileId = Number(id);
  let me: MeResponse | null;
  try {
    me = await getMeServerSafe();
  } catch {
    return <ProfileLoadError />;
  }
  let profile: PublicProfile | undefined;
  if (me) {
    try {
      profile = await getPublicProfileServer(profileId);
    } catch (error) {
      if (isApiError(error) && error.status === 404) notFound();
      if (isApiError(error) && error.status === 401) me = null;
      else return <ProfileLoadError />;
    }
  }
  return (
    <ProfileFollowsPageClient
      profileId={profileId}
      kind={kind}
      initialMe={me}
      initialProfile={profile}
    />
  );
}
