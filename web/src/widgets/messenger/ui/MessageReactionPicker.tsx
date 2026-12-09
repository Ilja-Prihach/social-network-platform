'use client';
import { useEffect, useLayoutEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { useDictionary } from 'next-intlayer';
import { messagingContent, type Message } from '@/entities/message';
import { FullEmojiPicker } from '@/shared/ui/EmojiPicker';
import { isApiError } from '@/shared/api/types';
import { messageMenuPosition } from './messageMenuPosition';
import styles from './Messenger.module.scss';
export type ReactionTarget = {
  messageId: string;
  anchor: { left: number; right: number; top: number; bottom: number };
  rtl: boolean;
  restoreFocus: () => void;
};
export function MessageReactionPicker({
  message,
  target,
  pending,
  error,
  onSelect,
  onClose,
}: {
  message: Message | null;
  target: ReactionTarget;
  pending: boolean;
  error: unknown;
  onSelect: (emoji?: string) => void;
  onClose: () => void;
}) {
  const text = useDictionary(messagingContent);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const available = !!message && !message.deletedAt;
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const position = () => {
      const visual = window.visualViewport;
      const viewport = {
        width: visual?.width ?? window.innerWidth,
        height: visual?.height ?? window.innerHeight,
        left: visual?.offsetLeft ?? 0,
        top: visual?.offsetTop ?? 0,
      };
      node.style.width = Math.max(0, Math.min(360, viewport.width - 16)) + 'px';
      node.style.height = Math.max(0, Math.min(520, viewport.height - 16)) + 'px';
      const coords = messageMenuPosition(
        target.anchor,
        node.getBoundingClientRect(),
        viewport,
        target.rtl,
      );
      node.style.left = coords.left + 'px';
      node.style.top = coords.top + 'px';
    };
    position();
    node.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [target]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const scroll = (event: Event) => {
      if (
        event.target instanceof Node &&
        event.target !== document &&
        !root.current?.contains(event.target)
      )
        onClose();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [onClose]);
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-labelledby={id}
      dir={target.rtl ? 'rtl' : 'ltr'}
      className={styles.reaction_catalog}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          onClose();
      }}
    >
      <div className={styles.reaction_heading}>
        <h2 id={id}>{text.chooseReaction.value}</h2>
        <button
          type="button"
          className={styles.message_action}
          onClick={onClose}
          aria-label={text.cancelAction.value}
        >
          ×
        </button>
      </div>
      {!available && <p role="status">{text.originalUnavailable.value}</p>}
      {!!error && (
        <p role="alert">
          {isApiError(error) && error.status === 400
            ? text.invalidEmoji.value
            : text.reactionFailed.value}
        </p>
      )}
      <div className={styles.reaction_catalog_body}>
        <FullEmojiPicker
          disabled={pending || !available}
          onSelect={(emoji) => {
            if (!pending && available) onSelect(emoji);
          }}
        />
      </div>
      {message?.myReaction && (
        <button
          className={styles.message_action}
          type="button"
          disabled={pending || !available}
          onClick={() => onSelect()}
        >
          {text.removeReaction.value} {message.myReaction}
        </button>
      )}
    </div>,
    document.body,
  );
}
