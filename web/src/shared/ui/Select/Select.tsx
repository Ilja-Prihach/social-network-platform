'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '@/shared/ui/Icon';
import clsx from 'clsx';
import styles from './Select.module.scss';

type SelectOption = { title: string; value: string; icon?: ReactNode };
type SelectPropsType<TValue extends string = string> = {
  className?: string;
  options: Array<SelectOption & { value: TValue }>;
  value?: TValue | null;
  placeholder?: string;
  onChange?: (value: TValue) => void;
  disabled?: boolean;
  label?: string;
};

export const Select = <TValue extends string = string>({
  options,
  value,
  placeholder,
  onChange,
  disabled,
  label,
  className,
}: SelectPropsType<TValue>) => {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const expanded = isOpen && !disabled && options.length > 0;
  const currentIndex = Math.max(0, Math.min(activeIndex, options.length - 1));
  const selectedOption = options.find((option) => option.value === value);
  const selectedTitle = selectedOption?.title ?? placeholder;
  const listId = `${id}-list`;
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;

  useEffect(() => {
    if (!expanded) return;
    listRef.current?.focus();
    const outside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [expanded]);

  useEffect(() => {
    if (expanded) listRef.current?.children[currentIndex]?.scrollIntoView({ block: 'nearest' });
  }, [expanded, currentIndex]);

  const close = () => {
    setIsOpen(false);
    buttonRef.current?.focus();
  };
  const open = () => {
    if (disabled || !options.length) return;
    setActiveIndex(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setIsOpen(true);
  };
  const selectValue = (nextValue: TValue) => {
    if (disabled) return;
    close();
    onChange?.(nextValue);
  };
  const handleListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (disabled) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex(Math.min(currentIndex + 1, options.length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex(Math.max(currentIndex - 1, 0));
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (options[currentIndex]) selectValue(options[currentIndex].value);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case 'Tab':
        if (event.shiftKey) {
          event.preventDefault();
          close();
        }
        break;
    }
  };

  return (
    <div
      data-open={expanded}
      className={clsx(styles.root, className)}
      ref={rootRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      {label && (
        <span id={labelId} className={styles.label_title}>
          {label}
        </span>
      )}
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-labelledby={label ? `${labelId} ${valueId}` : valueId}
        onClick={() => (expanded ? close() : open())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open();
          }
        }}
        ref={buttonRef}
        disabled={disabled}
        title={selectedTitle}
      >
        <span className={styles.value_wrapper}>
          {selectedOption?.icon && (
            <span className={styles.icon} aria-hidden>
              {selectedOption.icon}
            </span>
          )}
          <span id={valueId} className={styles.label}>
            {selectedTitle}
          </span>
        </span>
        <span aria-hidden>
          <Icon className={styles.arrow} iconId="arrow-ios-Down-outline" />
        </span>
      </button>
      {expanded && (
        <ul
          id={listId}
          ref={listRef}
          className={styles.list}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={label ? labelId : valueId}
          aria-activedescendant={`${id}-option-${currentIndex}`}
          onKeyDown={handleListKeyDown}
        >
          {options.map((option, index) => (
            <li
              id={`${id}-option-${index}`}
              className={styles.option}
              data-active={index === currentIndex}
              data-selected={option.value === value}
              role="option"
              aria-selected={option.value === value}
              key={option.value}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => selectValue(option.value)}
              title={option.title}
            >
              {option.icon && (
                <span className={styles.icon} aria-hidden>
                  {option.icon}
                </span>
              )}
              <span className={styles.option_label}>{option.title}</span>
              <span className={styles.marker} aria-hidden>
                {option.value === value && (
                  <Icon iconId="checkmark-outline" width="20" height="20" />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
