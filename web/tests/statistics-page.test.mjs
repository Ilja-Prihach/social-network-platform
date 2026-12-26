import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const zeros = { postsCount: 0, followersCount: 0, likesCount: 0, commentsCount: 0 };
function harness() {
  const h = { identity: { data: undefined }, query: {}, buttons: [], viewers: [], identityRetries: 0, refreshes: 0 };
  h.identity.refetch = () => h.identityRetries++;
  h.query.refetch = () => h.refreshes++;
  function load(path) {
    const loadedModule = { exports: {} };
    const source = ts.transpileModule(readFileSync(new URL(`../src/pages/statistics/${path}`, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    runInNewContext(source, {
      module: loadedModule, exports: loadedModule.exports, Intl,
      require(id) {
        if (id.endsWith('.scss')) return { default: {} };
        if (id === '../statistics.content') return load('statistics.content.ts');
        if (id === './StatisticsSummary') return load('ui/StatisticsSummary.tsx');
        if (id === 'intlayer') return { t: (values) => values };
        if (id === 'next-intlayer') return {
          useDictionary: (dict) => Object.fromEntries(Object.entries(dict.content).map(([k, v]) => [k, { value: v.ru }])),
          useLocale: () => ({ locale: 'ru' }),
        };
        if (id === '@/features/auth/model/useMe') return { useMe: () => h.identity };
        if (id === '../model/useAuthorStatistics') return { useAuthorStatistics: (id) => { h.viewers.push(id); return h.query; } };
        if (id === '@/shared/ui/Icon') return { Icon: () => null };
        if (id === '@/shared/ui/Button') return { Button: ({ children, variant: _variant, ...props }) => {
          h.buttons.push(props);
          return React.createElement(props.href ? 'a' : 'button', props, children);
        } };
        return require(id);
      },
    });
    return loadedModule.exports;
  }
  const { StatisticsPage } = load('ui/StatisticsPage.tsx');
  h.render = () => { h.buttons = []; return renderToStaticMarkup(React.createElement(StatisticsPage)); };
  return h;
}

test('identity loading/guest do not request totals; verification error retries without claiming logout', () => {
  const h = harness();
  assert.match(h.render(), /Загрузка…/);
  h.identity.data = null;
  assert.match(h.render(), /Войдите, чтобы посмотреть свою статистику/);
  assert.equal(h.buttons[0].href, '/sign-in');
  for (const data of [undefined, { userId: 'A' }]) {
    h.identity.data = data;
    h.identity.isError = true;
    const html = h.render();
    assert.match(html, /Не удалось проверить аккаунт/);
    assert.doesNotMatch(html, /href=|<dd/);
    h.buttons[0].onClick();
  }
  assert.equal(h.identityRetries, 2);
  assert.equal(h.viewers.length, 0);
});

test('successful zeros show four cards and refresh; pending disables refresh and keeps successful totals', () => {
  const h = harness();
  h.identity.data = { userId: 'A' };
  h.query.data = zeros;
  assert.equal((h.render().match(/<bdi>0<\/bdi>/g) ?? []).length, 4);
  h.buttons[0].onClick();
  assert.equal(h.refreshes, 1);
  h.query.isFetching = true;
  const pending = h.render();
  assert.match(pending, /Обновление…/);
  assert.equal(h.buttons[0].disabled, true);
  assert.match(pending, /aria-busy="true"/);
  assert.equal((pending.match(/<dd/g) ?? []).length, 4);
  h.identity.data = { userId: 'B' };
  h.render();
  assert.equal(h.viewers.at(-1), 'B');
});

test('statistics loading differs from failure; failed refresh hides cached data and offers retry', () => {
  const h = harness();
  h.identity.data = { userId: 'A' };
  h.query.isFetching = true;
  assert.match(h.render(), /Загрузка…/);
  assert.equal(h.buttons[0].disabled, true);
  h.query.isFetching = false;
  h.query.isError = true;
  h.query.data = { ...zeros, likesCount: 999 };
  const html = h.render();
  assert.match(html, /role="alert"/);
  assert.match(html, /Не удалось загрузить статистику/);
  assert.doesNotMatch(html, /<dd|999/);
  h.buttons[0].onClick();
  assert.equal(h.refreshes, 1);
});
