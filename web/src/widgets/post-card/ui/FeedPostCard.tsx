'use client';

import { useMemo, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { PostLikesSummary } from '@/entities/post';
import type { PostViewerPost } from '@/entities/post';
import { Icon } from '@/shared/ui/Icon';
import { UserBadge } from '@/entities/user';
import { PostMediaCarousel } from '@/entities/post/ui/PostMediaCarousel';
import { PostText } from '@/features/post/toggle-text';
import { usePostViewerActions, usePostLike, usePostSaveShare } from '@/features/post/post-actions';
import { useMe } from '@/features/auth/model/useMe';
import { usePostComments } from '@/features/post/post-comments';
import type { PostCardVM } from '../model/types';
import feedPostCardContent from '../feed-post-card.content';
import s from './FeedPostCard.module.scss';

type Props = {
  vm: PostCardVM;
  onOpen?: () => void;
  onHover?: () => void;
  profileHref?: string;
};

export function FeedPostCard({ vm, onOpen, onHover, profileHref }: Props) {
  const { post, author, likesCount, isLiked } = vm;
  const dictionary = useDictionary(feedPostCardContent);
  const { data: me, isPending: isAuthPending } = useMe();
  const comments = usePostComments(
    post.id,
    me === undefined ? undefined : (me?.userId ?? null),
    vm.commentsCount,
  );
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const isOwner = String(me?.profileId ?? '') === author.id;
  const postForActions = useMemo<PostViewerPost>(
    () => ({
      id: post.id,
      ownerId: Number(author.id),
      isFollowing: vm.isFollowing,
      isSaved: vm.isSaved,
      createdAt: post.createdAt,
      text: post.text,
      userName: author.username,
      avatarOwner: author.avatarUrl,
      media: post.media,
      likesCount,
      commentsCount: vm.commentsCount,
      isLiked,
      likesAvatars: vm.likesAvatars,
      likesUserName: vm.likesUserName,
    }),
    [
      author.id,
      vm.isFollowing,
      vm.isSaved,
      author.avatarUrl,
      author.username,
      isLiked,
      likesCount,
      post,
      vm.likesAvatars,
      vm.likesUserName,
      vm.commentsCount,
    ],
  );
  const saved = usePostSaveShare(postForActions, me === undefined ? undefined : (me?.userId ?? null));
  const like = usePostLike(postForActions, me === undefined ? undefined : (me?.userId ?? null));
  const {
    menuItems,
    isActionPending,
    isEditMode,
    descriptionDraft,
    setDescriptionDraft,
    descriptionForView,
    handleSaveChanges,
    handleRequestExitEditMode,
  } = usePostViewerActions({
    post: postForActions,
    isOwner,
    viewer: me,
    onClose: () => {
      setIsMenuOpen(false);
    },
  });

  return (
    <article className={s.card}>
      <header className={s.header}>
        <UserBadge variant="feed" user={author} createdAt={post.createdAt} profileHref={profileHref} />
        <div className={s.header_actions}>
          {isAuthPending ? (
            <div className={s.actions_skeleton} aria-hidden />
          ) : isEditMode ? (
            <button
              type="button"
              className={s.more_button}
              aria-label={dictionary.exitEditMode.value}
              onClick={handleRequestExitEditMode}
            >
              <Icon iconId="close-outline" />
            </button>
          ) : (
            <>
              <button
                type="button"
                className={s.more_button}
                aria-label={dictionary.openPostActions.value}
                onClick={() => setIsMenuOpen((value) => !value)}
              >
                <Icon iconId="more-horizontal-outline" />
              </button>

              {isMenuOpen && (
                <div className={s.post_menu}>
                  {menuItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={s.post_menu_item}
                      onClick={() => {
                        setIsMenuOpen(false);
                        item.onClick?.();
                      }}
                      disabled={isActionPending}
                    >
                      <Icon iconId={item.iconId} className={s.post_menu_icon} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </header>

      <div className={s.description}>
        {isEditMode ? (
          <textarea
            className={s.edit_description_input}
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            placeholder={dictionary.editDescriptionPlaceholder.value}
            aria-label={dictionary.editDescriptionPlaceholder.value}
            rows={4}
          />
        ) : descriptionForView ? (
          <PostText text={descriptionForView} />
        ) : null}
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

      {isEditMode ? (
        <>
          <div className={`${s.comment_box} ${s.comment_box_edit}`}>
            <button
              type="button"
              className={s.save_button}
              onClick={handleSaveChanges}
              disabled={isActionPending}
            >
              {dictionary.saveChanges.value}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={s.actions}>
            <div className={s.actions_left}>
              <button
                type="button"
                className={s.icon_button}
                aria-label={dictionary.likePost.value}
                aria-pressed={like.isLiked}
                onClick={like.onLike}
                disabled={like.isLikePending || isAuthPending}
              >
                <Icon iconId={like.isLiked ? 'heart' : 'heart-outline'} />
              </button>
              <button
                type="button"
                className={s.icon_button}
                aria-label={dictionary.viewComments.value}
                onClick={onOpen}
              >
                <Icon iconId="message-circle-outline" />
              </button>
              <button
                type="button"
                className={s.icon_button}
                aria-label={dictionary.sharePost.value}
                onClick={saved.onShare}
              >
                <Icon iconId="paper-plane-outline" />
              </button>
            </div>

            <button type="button" className={s.icon_button} aria-label={dictionary.savePost.value} aria-pressed={saved.isSaved} disabled={saved.isSavePending || isAuthPending} onClick={saved.onSave}>
              <Icon iconId={saved.isSaved ? "bookmark" : "bookmark-outline"} />
            </button>
          </div>

          <div className={s.body}>
            {typeof like.likesCount === 'number' && like.likesCount > 0 && (
              <p className={s.likes}>
                <PostLikesSummary count={like.likesCount} userName={like.likesUserName} />
              </p>
            )}

            <button type="button" className={s.comments_link} onClick={onOpen}>
              {dictionary.viewAllComments.value}
              {comments.count !== undefined && <> ({comments.count})</>}
            </button>
          </div>

          <form
            className={s.comment_box}
            onSubmit={(event) => {
              event.preventDefault();
              comments.submit();
            }}
          >
            <input
              className={s.comment_input}
              type="text"
              placeholder={dictionary.addCommentPlaceholder.value}
              aria-label={dictionary.addCommentPlaceholder.value}
              value={comments.draft}
              onChange={(event) => comments.onChange(event.target.value)}
              maxLength={4000}
            />
            <button type="submit" className={s.publish_button} disabled={!comments.canSubmit}>
              {dictionary.publish.value}
            </button>
            {comments.error && (
              <p className={s.comment_error} role="alert">
                {comments.error}
              </p>
            )}
          </form>
        </>
      )}
    </article>
  );
}
