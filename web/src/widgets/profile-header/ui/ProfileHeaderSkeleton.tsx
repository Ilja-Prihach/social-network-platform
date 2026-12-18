import styles from './ProfileHeader.module.scss';

export function ProfileHeaderSkeleton() {
  return (
    <div className={styles.profile_header} aria-hidden="true">
      <div className={styles.skeleton_avatar} />
      <div className={styles.skeleton_meta}>
        <div className={styles.skeleton_title} />
        <div className={styles.skeleton_line} />
        <div className={styles.skeleton_line} />
      </div>
    </div>
  );
}
