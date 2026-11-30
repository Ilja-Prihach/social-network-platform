'use client';

import styles from './MyProfilePage.module.scss';
import { useMe } from '@/features/auth/model/useMe';
import { ProfileUnavailable, ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { Button } from '@/shared/ui/Button';

export function MyProfilePage() {
  const { data: me, isPending, isError } = useMe();

  if (me) return <ProfileUnavailable />;
  if (isError) return <ProfileLoadError />;

  if (isPending) {
    return (
      <section className={styles.page}>
        <p className={styles.description}>Loading your profile...</p>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Authorization required</h1>
      <p className={styles.description}>Sign in to open your personal profile page.</p>
      <Button href="/sign-in" variant="primary">
        Sign In
      </Button>
    </section>
  );
}
