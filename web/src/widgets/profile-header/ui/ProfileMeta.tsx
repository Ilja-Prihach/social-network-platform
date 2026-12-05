import {
  useFollow,
  profileFollowContent,
  type FollowViewer,
  type PublicProfile,
  type FollowListKind,
} from '@/entities/profile';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { useDictionary, useLocale } from 'next-intlayer';
import profileHeaderContent from '../profile-header.content';
import styles from './ProfileMeta.module.scss';
import { ProfileFollowList } from './ProfileFollowList';

export type ProfileHeaderData = Pick<PublicProfile, 'id' | 'userName' | 'aboutMe'> & {
  isFollowing?: boolean;
} & {
  userMetadata?: Partial<PublicProfile['userMetadata']>;
};

type ProfileMetaProps = {
  profile: ProfileHeaderData;
  viewer: FollowViewer;
  isOwner: boolean;
};

export function ProfileMeta({ profile, isOwner, viewer }: ProfileMetaProps) {
  const [listKind, setListKind] = useState<FollowListKind | null>(null);
  const content = useDictionary(profileHeaderContent);
  const { locale } = useLocale();
  const followText = useDictionary(profileFollowContent);
  const follow = useFollow({ profileId: profile.id, isFollowing: profile.isFollowing, viewer });
  const formatCount = (value?: number) =>
    value === undefined ? '—' : new Intl.NumberFormat(locale).format(value);

  return (
    <div className={styles.profile_meta}>
      <div className={styles.profile_row}>
        <h1 className={styles.title}>{profile.userName}</h1>
        {isOwner ? (
          <Button
            href="/my-profile/settings"
            variant="secondary"
            className={styles.settings_button}
          >
            {content.profileSettings.value}
          </Button>
        ) : (
          <Button
            variant={profile.isFollowing ? 'secondary' : 'primary'}
            className={styles.settings_button}
            disabled={follow.isPending || profile.isFollowing === undefined}
            onClick={follow.onToggle}
          >
            {profile.isFollowing ? followText.unfollow.value : followText.follow.value}
          </Button>
        )}
      </div>

      <ul className={styles.stats}>
        <li className={styles.stat_item}>
          <button
            type="button"
            className={styles.stat_button}
            onClick={() => setListKind('following')}
          >
            <strong>{formatCount(profile.userMetadata?.following)}</strong>
            <span>{content.following.value}</span>
          </button>
        </li>
        <li className={styles.stat_item}>
          <button
            type="button"
            className={styles.stat_button}
            onClick={() => setListKind('followers')}
          >
            <strong>{formatCount(profile.userMetadata?.followers)}</strong>
            <span>{content.followers.value}</span>
          </button>
        </li>
        <li className={styles.stat_item}>
          <strong>{formatCount(profile.userMetadata?.publications)}</strong>
          <span>{content.publications.value}</span>
        </li>
      </ul>

      {profile.aboutMe && <p className={styles.about}>{profile.aboutMe}</p>}
      {listKind && (
        <ProfileFollowList
          key={`${viewer.userId}:${profile.id}:${listKind}`}
          profileId={profile.id}
          kind={listKind}
          viewer={viewer}
          onClose={() => setListKind(null)}
        />
      )}
    </div>
  );
}
