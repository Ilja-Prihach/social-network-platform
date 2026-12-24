import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { PostLikesSummary } from '@/entities/post';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './PostViewerFooter.module.scss';

type PostViewerFooterProps = {
  commentDraft: string;
  replyLabel?: string | null;
  replyTargetId?: number;
  cancelReplyLabel?: string;
  onCancelReply?: () => void;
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
  onShare: () => void;
  onSave: () => void;
  isSaved: boolean;
  isSavePending: boolean;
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
  replyLabel,
  replyTargetId,
  cancelReplyLabel,
  onCancelReply,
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
  onShare,
  onSave,
  isSaved,
  isSavePending,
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
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (replyTargetId) inputRef.current?.focus();
  }, [replyTargetId]);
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
          <button type="button" className={styles.icon_button} aria-label={sharePostLabel} onClick={onShare}>
            <Icon iconId="paper-plane-outline" />
          </button>
          <button type="button" className={styles.icon_button} aria-label={savePostLabel} onClick={onSave} aria-pressed={isSaved} disabled={isSavePending}>
            <Icon iconId={isSaved ? "bookmark" : "bookmark-outline"} />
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

      {replyLabel && (
        <div className={styles.reply_context} role="status">
          <Icon iconId="message-circle-outline" width="18" height="18" />
          <span>{replyLabel}</span>
          <Button type="button" variant="text" onClick={onCancelReply}>
            {cancelReplyLabel}
          </Button>
        </div>
      )}
      <form
        className={styles.add_comment}
        onSubmit={(event) => {
          event.preventDefault();
          onCommentSubmit();
        }}
      >
        <input
          ref={inputRef}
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
