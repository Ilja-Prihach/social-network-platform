import Image from 'next/image';
import styles from './Messenger.module.scss';

export function PeerAvatar({ name, src }: { name: string; src: string | null }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      <span>{Array.from(name).slice(0, 2).join('').toLocaleUpperCase()}</span>
      {src && (
        <Image
          className={styles.avatar_image}
          src={src}
          width={44}
          height={44}
          unoptimized
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      )}
    </span>
  );
}
