import {
  useFollow,
  profileFollowContent,
  type FollowViewer,
  type PublicProfile,
} from '@/entities/profile';
import { Button } from '@/shared/ui/Button';
import { useDictionary, useLocale } from 'next-intlayer';
import profileHeaderContent from '../profile-header.content';
import styles from './ProfileMeta.module.scss';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { StartConversationButton, PresenceLabel } from '@/features/messaging';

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
        <div className={styles.profile_actions}>
          {isOwner ? (
            <Button
              href="/my-profile/settings"
              variant="secondary"
              className={styles.settings_button}
            >
              {content.profileSettings.value}
            </Button>
          ) : (
            <>
              <StartConversationButton actor={viewer.userId} profileId={profile.id} />
              <Button
                variant={profile.isFollowing ? 'secondary' : 'primary'}
                className={styles.settings_button}
                disabled={follow.isPending || profile.isFollowing === undefined}
                onClick={follow.onToggle}
              >
                {profile.isFollowing ? followText.unfollow.value : followText.follow.value}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className={styles.presence}>
        <PresenceLabel profileId={profile.id} />
      </div>

      <ul className={styles.stats}>
        <li className={styles.stat_item}>
          <Link
            className={styles.stat_button}
            href={getLocalizedUrl(`/profile/${profile.id}/following`, locale)}
          >
            <strong>{formatCount(profile.userMetadata?.following)}</strong>
            <span>{content.following.value}</span>
          </Link>
        </li>
        <li className={styles.stat_item}>
          <Link
            className={styles.stat_button}
            href={getLocalizedUrl(`/profile/${profile.id}/followers`, locale)}
          >
            <strong>{formatCount(profile.userMetadata?.followers)}</strong>
            <span>{content.followers.value}</span>
          </Link>
        </li>
        <li className={styles.stat_item}>
          <strong>{formatCount(profile.userMetadata?.publications)}</strong>
          <span>{content.publications.value}</span>
        </li>
      </ul>

      {profile.aboutMe && <p className={styles.about}>{profile.aboutMe}</p>}
    </div>
  );
}
