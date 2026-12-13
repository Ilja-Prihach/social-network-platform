'use client';

import { useSyncExternalStore } from 'react';
import { createThemeStore, type ResolvedTheme, type ThemePreference } from './preference';

const store = typeof window === 'undefined' ? null : createThemeStore(window);
const serverSnapshot = () => 'system:dark';
const subscribe = (listener: () => void) => store?.subscribe(listener) ?? (() => {});
const getSnapshot = () => store?.getSnapshot() ?? serverSnapshot();

export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
  const [preference, resolvedTheme] = snapshot.split(':') as [ThemePreference, ResolvedTheme];
  return {
    preference,
    resolvedTheme,
    setPreference: (value: ThemePreference) => store?.setPreference(value),
  };
}
