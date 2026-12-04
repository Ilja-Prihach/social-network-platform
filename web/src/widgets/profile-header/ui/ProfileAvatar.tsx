import Image from 'next/image';
import { Icon } from '@/shared/ui/Icon';
import styles from './ProfileAvatar.module.scss';

type ProfileAvatarProps = {
  avatarUrl?: string;
  userName: string;
};

export function ProfileAvatar({ avatarUrl, userName }: ProfileAvatarProps) {
  return (
    <div className={styles.avatar_wrap}>
      {avatarUrl ? (
        <Image
          unoptimized={avatarUrl.startsWith('/api/v1/users/profile/avatar/')}
          src={avatarUrl}
          alt={userName}
          width={192}
          height={192}
          className={styles.avatar}
        />
      ) : (
        <span role="img" aria-label={userName}>
          <Icon iconId="image-outline" width="192" height="192" className={styles.avatar} />
        </span>
      )}
    </div>
  );
}
