'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import type { PostComment } from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { showModal } from '@/shared/ui/ModalWindow/ModalWindow';
import { CommentReactions } from './CommentReactions';
import { useCommentActions } from '../model/useCommentActions';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';

type Props = {
  comment: PostComment;
  postId: string;
  postOwnerId?: number;
  viewer?: Pick<MeResponse, 'userId' | 'profileId'> | null;
  dateLabel: string;
  onReply: (comment: PostComment) => void;
};

export function PostCommentItem({
  comment,
  postId,
  postOwnerId,
  viewer,
  dateLabel,
  onReply,
}: Props) {
  const text = useDictionary(content);
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const menuId = useId();
  const actions = useCommentActions(postId, comment.id, viewer?.userId);
  const canEdit = viewer?.profileId === comment.ownerId;
  const canDelete = canEdit || Boolean(viewer && viewer.profileId === postOwnerId);
  const editing = draft !== null;
  useEffect(() => {
    if (editing) editorRef.current?.focus();
  }, [editing]);
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);
  const length = draft === null ? 0 : Array.from(draft.trim()).length;
  const tooLong = length > 2000;
  const profileHref = getLocalizedUrl(`/profile/${comment.ownerId}`, locale);
  return (
    <>
      <Link href={profileHref} className={styles.avatar} aria-label={comment.userName}>
        {comment.avatarOwner ? (
          <Image unoptimized src={comment.avatarOwner} alt="" width={36} height={36} />
        ) : (
          <Icon iconId="person-outline" />
        )}
      </Link>
      <div className={styles.body}>
        <div className={styles.author_row}>
          <Link href={profileHref} className={styles.author}>
            {comment.userName}
          </Link>
          {canDelete && !editing && (
            <div
              ref={menuRef}
              className={styles.actions}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && open) {
                  event.stopPropagation();
                  setOpen(false);
                  buttonRef.current?.focus();
                }
              }}
            >
              <button
                ref={buttonRef}
                type="button"
                className={styles.menu_button}
                aria-label={text.actions.value}
                aria-expanded={open}
                aria-controls={menuId}
                disabled={actions.pending}
                onClick={() => setOpen((value) => !value)}
              >
                <Icon iconId="more-horizontal-outline" />
              </button>
              {open && (
                <div id={menuId} role="menu" className={styles.menu}>
                  {canEdit && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        setDraft(comment.text);
                      }}
                    >
                      <Icon iconId="edit-2-outline" width="20" height="20" />
                      <span>{text.edit.value}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.danger}
                    onClick={() => {
                      buttonRef.current?.focus();
                      setOpen(false);
                      showModal({
                        title: text.deleteTitle.value,
                        description: text.deleteConfirm.value,
                        confirmText: text.remove.value,
                        cancelText: text.cancel.value,
                        cancelVariant: 'secondary',
                        onConfirm: () => actions.run({ kind: 'delete' }),
                      });
                    }}
                  >
                    <Icon iconId="trash-outline" width="20" height="20" />
                    <span>{text.remove.value}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {draft !== null ? (
          <form
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (!actions.pending) setDraft(null);
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              const value = draft.trim();
              if (!value || tooLong || actions.pending) return;
              actions.run({ kind: 'update', text: value }, () =>
                setDraft((current) => (current?.trim() === value ? null : current)),
              );
            }}
          >
            <textarea
              ref={editorRef}
              className={styles.editor}
              aria-label={text.edit.value}
              aria-invalid={tooLong}
              value={draft}
              maxLength={4000}
              rows={3}
              onChange={(event) => setDraft(event.target.value)}
            />
            {tooLong && (
              <p role="alert" className={styles.error}>
                {text.tooLong.value}
              </p>
            )}
            <div className={styles.editor_actions}>
              <span className={`${styles.counter} ${tooLong ? styles.error : ''}`}>
                {length}/2000
              </span>
              <Button
                type="submit"
                variant="primary"
                className={styles.editor_button}
                disabled={!draft.trim() || tooLong || actions.pending}
              >
                {text.save.value}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className={styles.editor_button}
                disabled={actions.pending}
                onClick={() => setDraft(null)}
              >
                {text.cancel.value}
              </Button>
            </div>
          </form>
        ) : (
          <p className={styles.text}>
            {comment.replyToId !== null && (
              <span className={styles.reply_target}>
                {comment.replyToName ?? text.unavailableComment.value} ·{' '}
              </span>
            )}
            {comment.text}
          </p>
        )}
        <div className={styles.meta}>
          <time className={styles.date} dateTime={comment.createdAt}>
            {dateLabel}
          </time>
          {!editing && (
            <Button
              type="button"
              variant="text"
              className={styles.reply_button}
              disabled={actions.pending || viewer === undefined}
              onClick={() => onReply(comment)}
            >
              {text.reply.value}
            </Button>
          )}
        </div>
        <CommentReactions
          postId={postId}
          comment={comment}
          actor={viewer?.userId}
          authPending={viewer === undefined}
        />
      </div>
    </>
  );
}
