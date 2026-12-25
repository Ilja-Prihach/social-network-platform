import type { PostCardVM } from '../model/types';
import { UserBadge } from '@/entities/user';
import { PostText } from '@/features/post/toggle-text';
import { PostMediaCarousel } from '@/entities/post/ui/PostMediaCarousel';
import s from './PostCard.module.scss';

type Props = {
  vm: PostCardVM;
  onOpen?: () => void;
  onHover?: () => void;
  profileHref?: string;
};

export function PostCard({ vm, onOpen, onHover, profileHref }: Props) {
  const { post, author } = vm;

  return (
    <article className={s.card}>
      <header className={s.header}>
        <UserBadge variant="feed" user={author} createdAt={post.createdAt} profileHref={profileHref} />
      </header>

      <div className={s.body}>
        <PostText text={post.text} />
      </div>

      <div
        role={onOpen ? 'button' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        className={`${s.media} ${onOpen ? s.media_open : ''}`}
        onClick={onOpen}
        onMouseEnter={onHover}
        onFocus={onHover}
        onKeyDown={(event) => {
          if (!onOpen || event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen();
          }
        }}
      >
        <PostMediaCarousel media={post.media} variant="feed" />
      </div>
    </article>
  );
}
