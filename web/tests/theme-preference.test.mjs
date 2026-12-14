import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  createThemeStore,
  initializeTheme,
  parseThemePreference,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
} from '../src/shared/lib/theme/preference.ts';

function environment({ stored = null, dark = false, blocked = false } = {}) {
  const attributes = new Map();
  const handlers = new Map();
  const media = {
    matches: dark,
    addEventListener: (_, listener) => handlers.set('media', listener),
    removeEventListener: () => handlers.delete('media'),
  };
  const storage = {
    getItem: () => {
      if (blocked) throw new Error('denied');
      return stored;
    },
    setItem: (_, value) => {
      if (blocked) throw new Error('denied');
      stored = value;
    },
    removeItem: () => {
      if (blocked) throw new Error('denied');
      stored = null;
    },
  };
  const target = {
    document: { documentElement: { setAttribute: (key, value) => attributes.set(key, value) } },
    localStorage: storage,
    matchMedia: () => media,
    addEventListener: (_, listener) => handlers.set('storage', listener),
    removeEventListener: () => handlers.delete('storage'),
  };
  return { target, media, storage, handlers, attributes, stored: () => stored };
}

test('manual choice wins over OS; system removes override and follows OS again', () => {
  const env = environment({ dark: true });
  const store = createThemeStore(env.target);
  const changes = [];
  const stop = store.subscribe(() => changes.push(store.getSnapshot()));
  assert.equal(store.getSnapshot(), 'system:dark');
  store.setPreference('light');
  assert.equal(env.stored(), 'light');
  env.handlers.get('media')();
  assert.equal(store.getSnapshot(), 'light:light');
  store.setPreference('system');
  assert.equal(env.stored(), null);
  env.media.matches = false;
  env.handlers.get('media')();
  assert.equal(store.getSnapshot(), 'system:light');
  assert.equal(env.attributes.get(THEME_ATTRIBUTE), 'light');
  assert.deepEqual(changes, ['light:light', 'system:dark', 'system:light']);
  stop();
  assert.equal(env.handlers.size, 0);
});

test('storage events sync preferences, ignore unrelated/session events and handle clear', () => {
  const env = environment();
  const store = createThemeStore(env.target);
  const stop = store.subscribe(() => {});
  const event = (key, newValue, storageArea = env.storage) =>
    env.handlers.get('storage')({ key, newValue, storageArea });
  event('unrelated', 'dark');
  event(THEME_STORAGE_KEY, 'dark', {});
  assert.equal(store.getSnapshot(), 'system:light');
  event(THEME_STORAGE_KEY, 'dark');
  assert.equal(store.getSnapshot(), 'dark:dark');
  event(null, null);
  assert.equal(store.getSnapshot(), 'system:light');
  stop();
});

test('denied storage retains in-document choice; invalid data uses system', () => {
  const env = environment({ blocked: true });
  const store = createThemeStore(env.target);
  store.setPreference('dark');
  assert.equal(store.getSnapshot(), 'dark:dark');
  assert.equal(createThemeStore(env.target).getSnapshot(), 'system:light');
  assert.equal(parseThemePreference('<script>'), 'system');
});

test('serialized early bootstrap works without module scope and agrees with store', () => {
  for (const options of [
    { stored: 'light', dark: true },
    { stored: 'dark', dark: false },
    { stored: 'invalid', dark: true },
    { blocked: true, dark: false },
  ]) {
    const env = environment(options);
    runInNewContext(
      `(${initializeTheme.toString()})('social-network:web-theme','data-web-theme')`,
      {
        window: env.target,
        document: env.target.document,
      },
    );
    const resolved = createThemeStore(env.target).getSnapshot().split(':')[1];
    assert.equal(env.attributes.get(THEME_ATTRIBUTE), resolved);
  }
});
