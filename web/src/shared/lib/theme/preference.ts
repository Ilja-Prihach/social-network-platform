export const THEME_STORAGE_KEY = 'social-network:web-theme';
export const THEME_ATTRIBUTE = 'data-web-theme';
export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export function parseThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

// Self-contained: the same function is serialized into the pre-paint script.
export function initializeTheme(storageKey: string, attribute: string) {
  let preference: string | null = null;
  try {
    preference = window.localStorage.getItem(storageKey);
  } catch {
    // Storage can be denied independently of matchMedia.
  }
  const resolved =
    preference === 'light' || preference === 'dark'
      ? preference
      : window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  document.documentElement.setAttribute(attribute, resolved);
}

export const THEME_BOOTSTRAP = `(${initializeTheme.toString()})(${JSON.stringify(THEME_STORAGE_KEY)},${JSON.stringify(THEME_ATTRIBUTE)});`;

export function createThemeStore(target: Window) {
  const media = target.matchMedia('(prefers-color-scheme: dark)');
  const readPreference = () => {
    try {
      return parseThemePreference(target.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return 'system';
    }
  };
  let preference = readPreference();
  const resolve = (): ResolvedTheme =>
    preference === 'system' ? (media.matches ? 'dark' : 'light') : preference;
  let snapshot = `${preference}:${resolve()}`;
  const listeners = new Set<() => void>();
  const publish = () => {
    const resolved = resolve();
    target.document.documentElement.setAttribute(THEME_ATTRIBUTE, resolved);
    const next = `${preference}:${resolved}`;
    if (snapshot === next) return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
    try {
      if (event.storageArea && event.storageArea !== target.localStorage) return;
    } catch {
      return;
    }
    preference = event.key === null ? 'system' : parseThemePreference(event.newValue);
    publish();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      if (!listeners.size) {
        media.addEventListener('change', publish);
        target.addEventListener('storage', onStorage);
        publish();
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          media.removeEventListener('change', publish);
          target.removeEventListener('storage', onStorage);
        }
      };
    },
    setPreference(value: ThemePreference) {
      preference = parseThemePreference(value);
      try {
        if (preference === 'system') target.localStorage.removeItem(THEME_STORAGE_KEY);
        else target.localStorage.setItem(THEME_STORAGE_KEY, preference);
      } catch {
        // Keep the choice in this document when persistence is unavailable.
      }
      publish();
    },
  };
}
