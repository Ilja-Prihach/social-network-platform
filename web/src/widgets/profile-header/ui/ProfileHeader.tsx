import type { FollowViewer } from '@/entities/profile';
import { ProfileAvatar } from './ProfileAvatar';
import { ProfileMeta, type ProfileHeaderData } from './ProfileMeta';
import styles from './ProfileHeader.module.scss';

type ProfileHeaderProps = {
  profile: ProfileHeaderData;
  viewer: FollowViewer;
  avatarUrl?: string;
  isOwner: boolean;
};

export function ProfileHeader({ profile, avatarUrl, isOwner, viewer }: ProfileHeaderProps) {
  return (
    <div className={styles.profile_header}>
      <ProfileAvatar avatarUrl={avatarUrl} userName={profile.userName} />
      <ProfileMeta viewer={viewer} profile={profile} isOwner={isOwner} />
    </div>
  );
}
