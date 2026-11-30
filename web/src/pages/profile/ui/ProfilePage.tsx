'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import styles from './ProfilePage.module.scss';
import { ProfileUnavailable, ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { useMe } from '@/features/auth/model/useMe';

export function ProfilePage() {
  const router = useRouter();
  const { locale } = useLocale();
  const { data: me, isPending, isError } = useMe();
  const userId = me?.userId;

  useEffect(() => {
    if (isPending || isError || userId) return;
    router.replace(getLocalizedUrl('/sign-in', locale));
  }, [isPending, isError, userId, router, locale]);

  if (me) return <ProfileUnavailable />;
  if (isError) return <ProfileLoadError />;

  return (
    <section className={styles.page}>
      <p className={styles.description}>Redirecting...</p>
    </section>
  );
}
