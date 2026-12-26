import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(path, mocks = {}) {
  const loadedModule = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(source, {
    module: loadedModule,
    exports: loadedModule.exports,
    Intl,
    require: (id) => (id in mocks ? mocks[id] : require(id)),
  });
  return loadedModule.exports;
}

const { Icon } = load('src/shared/ui/Icon/Icon.tsx');
const { StatisticsSummary } = load('src/pages/statistics/ui/StatisticsSummary.tsx', {
  '@/shared/ui/Icon': { Icon },
  './StatisticsSummary.module.scss': { default: {} },
});
const { default: dictionary } = load('src/pages/statistics/statistics.content.ts', {
  intlayer: { t: (translations) => translations },
});
const statistics = { postsCount: 0, followersCount: 1234, likesCount: 56789, commentsCount: 42 };
const labelsFor = (locale) =>
  Object.fromEntries(Object.keys(statistics).map((field) => [field, dictionary.content[field][locale]]));

test('four successful zero counts remain visible and paired with their labels', () => {
  const labels = labelsFor('ru');
  const html = renderToStaticMarkup(
    React.createElement(StatisticsSummary, {
      statistics: Object.fromEntries(Object.keys(statistics).map((field) => [field, 0])),
      labels,
      locale: 'ru',
    }),
  );
  assert.equal((html.match(/<dt/g) ?? []).length, 4);
  assert.equal((html.match(/<dd/g) ?? []).length, 4);
  assert.equal((html.match(/<bdi>0<\/bdi>/g) ?? []).length, 4);
  for (const label of Object.values(labels)) assert.ok(html.includes(`<span>${label}</span>`));
  assert.equal((html.match(/aria-hidden="true"/g) ?? []).length, 4);
});

test('all six locales pair each translated metric with its full, locally formatted count', () => {
  for (const locale of ['en', 'ru', 'fr', 'es', 'it', 'he']) {
    const labels = labelsFor(locale);
    const html = renderToStaticMarkup(React.createElement(StatisticsSummary, { statistics, labels, locale }));
    const pairs = [...html.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*><bdi>(.*?)<\/bdi><\/dd>/g)];
    assert.equal(pairs.length, 4, locale);
    Object.entries(statistics).forEach(([field, value], index) => {
      assert.equal(typeof labels[field], 'string', `${locale}/${field}`);
      assert.ok(pairs[index][1].includes(`<span>${labels[field]}</span>`), `${locale}/${field}`);
      assert.equal(pairs[index][2], new Intl.NumberFormat(locale).format(value), `${locale}/${field}`);
    });
  }
});
