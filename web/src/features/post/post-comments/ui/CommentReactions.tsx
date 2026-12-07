'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import type { PostComment } from '@/entities/post';
import { EmojiPicker } from '@/shared/ui/EmojiPicker';
import { useCommentReaction } from '../model/useCommentReaction';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';

export function CommentReactions({
  postId,
  comment,
  actor,
  authPending,
}: {
  postId: string;
  comment: PostComment;
  actor?: string;
  authPending: boolean;
}) {
  const text = useDictionary(content);
  const action = useCommentReaction(postId, comment.id, actor);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);
  const selected = comment.myReaction ?? null;
  const pick = (emoji: string) => {
    setOpen(false);
    trigger.current?.focus();
    action.pick(emoji === selected ? null : emoji);
  };
  const disabled = action.pending || authPending;
  return (
    <div ref={root} className={styles.reactions}>
      {(comment.reactions ?? []).map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          className={styles.reaction_button}
          aria-pressed={selected === reaction.emoji}
          aria-label={`${text.reactions.value}: ${reaction.emoji} · ${reaction.count}`}
          disabled={disabled}
          onClick={() => pick(reaction.emoji)}
        >
          {reaction.emoji} <span>{reaction.count}</span>
        </button>
      ))}
      <button
        ref={trigger}
        type="button"
        className={styles.reaction_button}
        aria-label={text.react.value}
        title={text.react.value}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={pickerId}
        disabled={disabled}
        onClick={() => {
          if (!actor) action.pick(null);
          else setOpen((value) => !value);
        }}
      >
        <span aria-hidden="true">☺</span>
      </button>
      {open && (
        <div
          id={pickerId}
          role="dialog"
          aria-label={text.reactions.value}
          className={styles.reaction_picker}
        >
          <EmojiPicker
            selected={selected}
            disabled={disabled}
            onSelect={pick}
            onClose={() => {
              setOpen(false);
              trigger.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
