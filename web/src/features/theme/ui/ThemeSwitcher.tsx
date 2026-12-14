'use client';

import { useDictionary } from 'next-intlayer';
import { useTheme } from '@/shared/lib/theme/useTheme';
import { parseThemePreference } from '@/shared/lib/theme/preference';
import content from './theme.content';
import styles from './ThemeSwitcher.module.scss';

export function ThemeSwitcher() {
  const text = useDictionary(content);
  const { preference, setPreference } = useTheme();
  const currentLabel = text[preference].value;

  return (
    <div className={styles.root} title={`${text.label.value}: ${currentLabel}`}>
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {preference === 'dark' ? (
          <path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z" />
        ) : preference === 'light' ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
          </>
        ) : (
          <>
            <rect x="3" y="4" width="18" height="13" rx="2" />
            <path d="M8 21h8m-4-4v4" />
          </>
        )}
      </svg>
      <select
        className={styles.select}
        aria-label={text.label.value}
        value={preference}
        onChange={(event) => setPreference(parseThemePreference(event.target.value))}
      >
        <option value="system">{text.system.value}</option>
        <option value="light">{text.light.value}</option>
        <option value="dark">{text.dark.value}</option>
      </select>
    </div>
  );
}
