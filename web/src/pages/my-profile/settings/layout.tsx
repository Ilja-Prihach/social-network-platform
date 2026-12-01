import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import { getLocalizedUrl } from 'intlayer';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import type { MeResponse } from '@/entities/user/api/me';
import { SettingsTabsLayout } from './ui/SettingsTabsLayout';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function MyProfileSettingsLayout({ params, children }: Props) {
  let me: MeResponse | null;
  try {
    me = await getMeServerSafe();
  } catch {
    return <ProfileLoadError />;
  }
  if (!me) redirect(getLocalizedUrl('/sign-in', (await params).locale));
  return <SettingsTabsLayout>{children}</SettingsTabsLayout>;
}
