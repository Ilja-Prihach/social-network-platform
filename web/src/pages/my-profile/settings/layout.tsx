import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getMeServerSafe } from '@/entities/user/api/me.server';
import { ProfileUnavailable } from '@/entities/user/ui/ProfileUnavailable';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function MyProfileSettingsLayout({ params }: Props) {
  const me = await getMeServerSafe();
  if (!me) redirect(`/${(await params).locale}/sign-in`);
  return <ProfileUnavailable />;
}
