'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useDictionary } from 'next-intlayer';
import { useMe } from '@/features/auth/model/useMe';
import { useMyProfileQuery } from '@/features/profile/model/useMyProfileQuery';
import type { MeResponse } from '@/entities/user/api/me';
import content from '@/entities/user/profile-unavailable.content';
import type { PostViewerPost } from '@/entities/post';
import type { PublicProfile } from '@/entities/profile';
import { ProfileDetailsPageClient, type OwnProfileState } from './ProfileDetailsPageClient';
import { Button } from '@/shared/ui/Button';
import styles from './ProfileDetailsPage.module.scss';

type OwnProfileProps = {
  profileId: number;
  initialMe: MeResponse | null;
  initialProfile?: PublicProfile;
  initialPost?: PostViewerPost | null;
  initialPostError?: boolean;
};

export function OwnProfile({
  profileId,
  initialMe,
  initialProfile,
  initialPost,
  initialPostError,
}: OwnProfileProps) {
  const text = useDictionary(content);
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
  else if (resolvedMe.profileId !== profileId) {
    return (
      <ProfileDetailsPageClient
        key={`${resolvedMe.userId}:${profileId}`}
        profileId={profileId}
        viewer={resolvedMe}
        initialProfile={initialProfile}
        initialPost={initialPost}
        initialPostError={initialPostError}
      />
    );
  } else {
    return (
      <OwnProfileContent
        key={resolvedMe.userId}
        user={resolvedMe}
        initialPost={initialPost}
        initialPostError={initialPostError}
      />
    );
  }

  return (
    <section className={styles.page}>
      <div className={styles.main}>
        <div className={styles.content}>
          <div className={styles.state}>{body}</div>
        </div>
      </div>
    </section>
  );
}

function OwnProfileContent({
  user,
  initialPost,
  initialPostError,
}: {
  user: MeResponse;
  initialPost?: PostViewerPost | null;
  initialPostError?: boolean;
}) {
  const profile = useMyProfileQuery(user);

  const state: OwnProfileState =
    profile.isError || (profile.data && profile.data.id !== user.profileId)
      ? { status: 'error' }
      : profile.isPending
        ? { status: 'pending' }
        : { status: 'success', data: profile.data };

  return (
    <ProfileDetailsPageClient
      profileId={user.profileId}
      viewer={user}
      ownProfile={state}
      initialPost={initialPost}
      initialPostError={initialPostError}
    />
  );
}
