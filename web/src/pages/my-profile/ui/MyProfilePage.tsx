import { redirect } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import type { MeResponse } from '@/entities/user/api/me';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';

export async function MyProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  let me: MeResponse | null;
  try {
    me = await getMeServerSafe();
  } catch {
    return <ProfileLoadError />;
  }
  redirect(getLocalizedUrl(me ? `/profile/${me.profileId}` : '/sign-in', locale));
}
