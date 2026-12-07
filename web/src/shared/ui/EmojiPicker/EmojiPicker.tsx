'use client';

import { useEffect, useRef } from 'react';
import { useDictionary } from 'next-intlayer';
import content from './emoji-picker.content';
import { EMOJI_OPTIONS } from './emojis';
import styles from './EmojiPicker.module.scss';

type Props = {
  onSelect: (emoji: string) => void;
  selected?: string | null;
  disabled?: boolean;
  onClose?: () => void;
};

export function EmojiPicker({ onSelect, selected, disabled, onClose }: Props) {
  const text = useDictionary(content);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const button =
      root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
      root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    button?.focus();
  }, []);
  return (
    <div
      ref={root}
      role="group"
      aria-label={text.label.value}
      className={styles.picker}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && onClose) {
          event.stopPropagation();
          event.preventDefault();
          onClose();
        }
      }}
    >
      {EMOJI_OPTIONS.map((emoji) => (
        <button
          key={emoji.value}
          type="button"
          className={styles.emoji_button}
          aria-label={`${emoji.value} ${text[emoji.name].value}`}
          title={text[emoji.name].value}
          aria-pressed={selected === emoji.value}
          disabled={disabled}
          onClick={() => onSelect(emoji.value)}
        >
          {emoji.value}
        </button>
      ))}
    </div>
  );
}
