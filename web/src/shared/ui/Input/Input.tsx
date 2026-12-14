'use client';

import { useId, type ChangeEvent, type ReactNode } from 'react';
import styles from './Input.module.scss';

export type InputProps = {
  id?: string;
  label?: string;
  type?: 'text' | 'password' | 'email' | 'search';
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  error?: ReactNode;
  dir?: 'ltr' | 'rtl';
  readonly?: boolean;

  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  rightIconLabel?: string;
  onLeftIconClick?: () => void;
  onRightIconClick?: () => void;
};

export const Input = ({
  id,
  label,
  type = 'text',
  value = '',
  onChange,
  disabled = false,
  placeholder,
  error,
  dir = 'ltr',
  readonly = false,
  leftIcon,
  rightIcon,
  rightIconLabel,
  onLeftIconClick,
  onRightIconClick,
}: InputProps) => {
  const generatedId = useId();
  const inputId = id ?? `input-${generatedId}`;
  const errorId = `${inputId}-error`;

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange?.(e.target.value);
  };

  const blockClassName = [
    styles.block,
    error && styles.block_error,
    disabled && styles.block_disabled,
  ]
    .filter(Boolean)
    .join(' ');

  const inputClassName = [
    styles.input_element,
    leftIcon && styles.input_element_search,
    rightIcon && styles.input_element_pass,
    error && styles.error,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.input}>
      {label && (
        <label htmlFor={inputId} className={styles.input_label}>
          {label}
        </label>
      )}

      <div className={`${styles.input_box} ${blockClassName}`}>
        {leftIcon &&
          (onLeftIconClick ? (
            <button
              type="button"
              className={styles.search_icon}
              onClick={onLeftIconClick}
              aria-label={label}
              disabled={disabled}
            >
              {leftIcon}
            </button>
          ) : (
            <span className={styles.search_icon} aria-hidden>
              {leftIcon}
            </span>
          ))}

        <input
          id={inputId}
          type={type}
          className={inputClassName}
          placeholder={placeholder}
          disabled={disabled}
          value={value}
          onChange={handleChange}
          dir={dir}
          readOnly={readonly}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
        />

        {rightIcon &&
          (onRightIconClick ? (
            <button
              type="button"
              className={styles.pass_icon}
              onClick={onRightIconClick}
              aria-label={rightIconLabel ?? label}
              disabled={disabled}
            >
              {rightIcon}
            </button>
          ) : (
            <span className={styles.pass_icon} aria-hidden>
              {rightIcon}
            </span>
          ))}
      </div>

      {error && (
        <span id={errorId} className={styles.input_text_error}>
          {error}
        </span>
      )}
    </div>
  );
};
