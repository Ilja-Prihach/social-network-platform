import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const labels = Object.fromEntries(['title', 'pending', 'link', 'password', 'submit', 'cancelled', 'expired', 'failed', 'retryMe', 'retryLink', 'retry', 'restart', 'signIn', 'forgotPassword', 'wrongPassword', 'rateLimited', 'unavailable'].map((key) => [key, key]));
const exports = {};
const code = ts.transpileModule(readFileSync(new URL('../src/pages/oauth/google/ui/GoogleCallbackView.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
runInNewContext(code, { exports, require: (id) => {
  if (id.endsWith('.scss')) return { default: {} };
  if (id === '@/shared/ui/Button') return { Button: ({ children, variant, href, ...props }) => React.createElement(href ? 'a' : 'button', { ...props, href, 'data-variant': variant }, children) };
  if (id.includes('InputPassword')) return { InputPassword: ({ label, onChange, ...props }) => React.createElement('label', null, label, React.createElement('input', { ...props, type: 'password', onChange: (event) => onChange(event.target.value) })) };
  return require(id);
} });
function tree(overrides = {}) {
  return exports.GoogleCallbackView({ screen: 'pending', labels, password: '', busy: false,
    onSubmit() {}, onRetry() {}, onRestart() {}, onPasswordChange() {}, ...overrides });
}
function find(element, predicate) {
  if (!React.isValidElement(element)) return undefined;
  if (predicate(element)) return element;
  for (const child of React.Children.toArray(element.props.children)) {
    const result = find(child, predicate);
    if (result) return result;
  }
}

test('pending state announces progress without exposing password controls', () => {
  const html = renderToStaticMarkup(tree({ busy: true }));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /role="status">pending/);
  assert.doesNotMatch(html, /<form|type="password"|>restart</);
});

test('link uses password input, escapes account email and announces a retryable error', () => {
  const html = renderToStaticMarkup(tree({ screen: 'link', email: '<script>@example.test', password: 'a', feedback: 'wrongPassword' }));
  assert.match(html, /&lt;script&gt;@example.test/);
  assert.match(html, /type="password"/);
  assert.match(html, /role="alert">wrongPassword/);
  assert.match(html, /href="\/forgot-password"/);
  assert.match(html, /href="\/sign-in"/);
});

test('form prevents native navigation and submits only a nonempty password while idle', () => {
  let submissions = 0;
  let prevented = 0;
  for (const [password, busy, expected] of [['', false, 0], ['Password1', true, 0], ['Password1', false, 1]]) {
    const view = tree({ screen: 'link', password, busy, onSubmit: () => submissions++ });
    find(view, (element) => element.type === 'form').props.onSubmit({ preventDefault: () => prevented++ });
    assert.equal(submissions, expected);
    const submit = find(view, (element) => element.props.type === 'submit');
    assert.equal(submit.props.disabled, busy || !password);
  }
  assert.equal(prevented, 3);
});

test('me retry stays distinct from a new Google flow and terminal outcomes offer restart', () => {
  let retry = 0, restart = 0;
  const view = tree({ screen: 'retryMe', onRetry: () => retry++, onRestart: () => restart++ });
  find(view, (element) => element.props.children === 'retry').props.onClick();
  find(view, (element) => element.props.children === 'restart').props.onClick();
  assert.equal(retry, 1);
  assert.equal(restart, 1);
  const retryLink = tree({ screen: 'retryLink', onRetry: () => retry++ });
  find(retryLink, (element) => element.props.children === 'retry').props.onClick();
  assert.equal(retry, 2);
  for (const screen of ['cancelled', 'expired', 'failed']) {
    const html = renderToStaticMarkup(tree({ screen }));
    assert.match(html, new RegExp(`role="status">${screen}`));
    assert.doesNotMatch(html, /<form|>retry</);
  }
});
