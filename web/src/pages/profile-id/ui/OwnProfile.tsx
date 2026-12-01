'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useDictionary } from 'next-intlayer';
import { useMe } from '@/features/auth/model/useMe';
import { useMyProfileQuery } from '@/features/profile/model/useMyProfileQuery';
import type { MeResponse } from '@/entities/user/api/me';
import content from '@/entities/user/profile-unavailable.content';
import profileHeaderContent from '@/widgets/profile-header/profile-header.content';
import { Button } from '@/shared/ui/Button';
import styles from './ProfileDetailsPage.module.scss';

type OwnProfileProps = {
  profileId: number;
  initialMe: MeResponse | null;
};

export function OwnProfile({ profileId, initialMe }: OwnProfileProps) {
  const text = useDictionary(content);
  const profileText = useDictionary(profileHeaderContent);
  const { data: me, isError } = useMe();
  const router = useRouter();
  const refreshedUser = useRef<string | null>(null);
  const resolvedMe = me === undefined ? initialMe : me;
  const accountChanged = Boolean(resolvedMe && resolvedMe.userId !== initialMe?.userId);

  useEffect(() => {
    if (!accountChanged || !resolvedMe || refreshedUser.current === resolvedMe.userId) return;
    refreshedUser.current = resolvedMe.userId;
    router.refresh();
  }, [accountChanged, resolvedMe, router]);

  let body;
  if (isError) body = <p role="alert">{text.loadError}</p>;
  else if (!resolvedMe) {
    body = (
      <>
        <h1>{text.signInRequired}</h1>
        <Button href="/sign-in">{text.signIn}</Button>
      </>
    );
  } else if (accountChanged) body = <p role="status">{text.loading}</p>;
  else if (resolvedMe.profileId !== profileId) body = <h1>{text.otherProfile}</h1>;
  else {
    body = (
      <>
        <h1>{text.ownTitle}</h1>
        <dl>
          <dt>{text.userName}</dt>
          <dd>{resolvedMe.userName}</dd>
          <dt>{text.email}</dt>
          <dd>{resolvedMe.email}</dd>
        </dl>
        <OwnProfileDescription key={resolvedMe.userId} user={resolvedMe} />
        <p>{text.privateEmail}</p>
        <Button href="/my-profile/settings" variant="secondary">
          {profileText.profileSettings}
        </Button>
      </>
    );
  }

  return (
    <section className={styles.page}>
      <div className={styles.main}>
        <div className={styles.content}>{body}</div>
      </div>
    </section>
  );
}

function OwnProfileDescription({ user }: { user: MeResponse }) {
  const text = useDictionary(content);
  const profile = useMyProfileQuery(user);

  if (profile.isError || (profile.data && profile.data.id !== user.profileId)) {
    return <p role="alert">{text.loadError}</p>;
  }
  if (profile.isPending) return <p role="status">{text.loading}</p>;
  return profile.data.aboutMe ? <p>{profile.data.aboutMe}</p> : null;
}
