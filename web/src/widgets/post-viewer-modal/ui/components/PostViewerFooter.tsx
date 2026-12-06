import Image from 'next/image';
import { PostLikesSummary } from '@/entities/post';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './PostViewerFooter.module.scss';

type PostViewerFooterProps = {
  commentDraft: string;
  onCommentChange: (value: string) => void;
  onCommentSubmit: () => void;
  canComment: boolean;
  commentError: string | null;
  isAuthPending?: boolean;
  isEditMode: boolean;
  isActionPending: boolean;
  likeIconId: string;
  isLiked: boolean;
  isLikePending: boolean;
  onLike: () => void;
  likesCount: number | null;
  likesAvatars: string[];
  createdAtLabel: string;
  onSaveChanges: () => void;
  saveChangesText: string;
  likePostLabel: string;
  sharePostLabel: string;
  savePostLabel: string;
  likesUserName: string | null;
  addCommentPlaceholder: string;
  publishText: string;
};

export function PostViewerFooter({
  commentDraft,
  onCommentChange,
  onCommentSubmit,
  canComment,
  commentError,
  isAuthPending,
  isEditMode,
  isActionPending,
  likeIconId,
  isLiked,
  isLikePending,
  onLike,
  likesCount,
  likesAvatars,
  createdAtLabel,
  onSaveChanges,
  saveChangesText,
  likePostLabel,
  sharePostLabel,
  savePostLabel,
  likesUserName,
  addCommentPlaceholder,
  publishText,
}: PostViewerFooterProps) {
  const hasLikesData = likesCount !== null || likesAvatars.length > 0;

  if (isAuthPending) {
    return (
      <>
        <div className={styles.actions}>
          <div className={styles.skeleton_row}>
            <span className={styles.skeleton_icon} />
            <span className={styles.skeleton_icon} />
            <span className={styles.skeleton_icon} />
            <span className={styles.skeleton_spacer} />
          </div>
          <div className={styles.skeleton_line} />
        </div>
        <div className={styles.add_comment}>
          <div className={styles.skeleton_input} />
          <div className={styles.skeleton_button} />
        </div>
      </>
    );
  }

  if (isEditMode) {
    return (
      <div className={`${styles.add_comment} ${styles.add_comment_edit}`}>
        <Button
          type="button"
          variant="primary"
          className={styles.save_button}
          onClick={onSaveChanges}
          disabled={isActionPending}
        >
          {saveChangesText}
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className={styles.actions}>
        <div className={styles.reaction_buttons}>
          <button
            type="button"
            className={styles.icon_button}
            aria-label={likePostLabel}
            onClick={onLike}
            aria-pressed={isLiked}
            disabled={isLikePending}
          >
            <Icon iconId={likeIconId} />
          </button>
          <button type="button" className={styles.icon_button} aria-label={sharePostLabel}>
            <Icon iconId="paper-plane-outline" />
          </button>
          <button type="button" className={styles.icon_button} aria-label={savePostLabel}>
            <Icon iconId="bookmark-outline" />
          </button>
        </div>

        {hasLikesData && (
          <div className={styles.likes_row}>
            {likesAvatars.length > 0 && (
              <div className={styles.likes_avatars} aria-hidden>
                {likesAvatars.map((avatar, index) => (
                  <div key={`${avatar}-${index}`} className={styles.likes_avatar}>
                    <Image
                      unoptimized={avatar.startsWith('/api/v1/users/profile/avatar/')}
                      src={avatar}
                      alt=""
                      fill
                      sizes="24px"
                    />
                  </div>
                ))}
              </div>
            )}
            {likesCount !== null && (
              <p className={styles.likes}>
                <PostLikesSummary count={likesCount} userName={likesUserName} />
              </p>
            )}
          </div>
        )}
        <p className={styles.created_at}>{createdAtLabel}</p>
      </div>

      <form
        className={styles.add_comment}
        onSubmit={(event) => {
          event.preventDefault();
          onCommentSubmit();
        }}
      >
        <input
          className={styles.add_comment_input}
          type="text"
          placeholder={addCommentPlaceholder}
          aria-label={addCommentPlaceholder}
          value={commentDraft}
          onChange={(event) => onCommentChange(event.target.value)}
          maxLength={4000}
        />
        <button type="submit" className={styles.publish_button} disabled={!canComment}>
          {publishText}
        </button>
        {commentError && (
          <p className={styles.comment_error} role="alert">
            {commentError}
          </p>
        )}
      </form>
    </>
  );
}
