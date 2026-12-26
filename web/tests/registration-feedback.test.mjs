import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, imports, globals = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(source, {
    exports,
    ...globals,
    require(id) {
      assert.ok(id in imports, `Unexpected dependency: ${id}`);
      return imports[id];
    },
  });
  return exports;
}
const dictionary = load('src/widgets/auth/sign-up-form/sign-up-form.content.ts', {
  intlayer: { t: (translations) => translations },
});
const errors = load('src/entities/auth/api/registrationErrors.ts', {
  '@/shared/api/types': load('src/shared/api/types.ts', {}),
});
function harness(locale, failure) {
  const state = ['FreshAuthor', 'author@example.test', 'Password123!', 'Password123!', true];
  let index = 0;
  const h = { alerts: [], navigations: [], requests: [] };
  const { useSignUpForm } = load(
    'src/widgets/auth/sign-up-form/model/useSignUpForm.ts',
    {
      react: {
        useState(initial) {
          const current = index++;
          if (current >= state.length) state[current] = initial;
          return [
            state[current],
            (value) => {
              state[current] = typeof value === 'function' ? value(state[current]) : value;
            },
          ];
        },
      },
      'next/navigation': { useRouter: () => ({ push: (url) => h.navigations.push(url) }) },
      'next-intlayer': {
        useLocale: () => ({ locale }),
        useDictionary: (dict) =>
          Object.fromEntries(
            Object.entries(dict.content).map(([key, value]) => [key, { value: value[locale] }]),
          ),
      },
      intlayer: { getLocalizedUrl: (path, lang) => `/${lang}${path}` },
      '@/entities/auth/model/useSignUpMutation': {
        useSignUpMutation: () => ({
          isPending: false,
          mutateAsync: async (body) => {
            h.requests.push(body);
            if (failure) throw failure;
            return { ok: true };
          },
        }),
      },
      '@/entities/auth/api/registrationErrors': errors,
      '@/shared/api/types': load('src/shared/api/types.ts', {}),
      '@/shared/ui/Alert/Alert': { showAlert: (message, type) => h.alerts.push({ message, type }) },
      '../sign-up-form.content': dictionary,
    },
    { TextEncoder, URLSearchParams },
  );
  h.render = function useTestForm() {
    index = 0;
    return useSignUpForm();
  };
  h.submit = () => h.render().submit({ preventDefault() {} });
  return h;
}
const conflict = {
  status: 409,
  data: {
    error: {
      code: 'EMAIL_ALREADY_REGISTERED',
      message: 'Email is already registered',
      fields: { email: 'Email is already registered' },
    },
  },
};

test('duplicate email shows localized field/alert in six locales, keeps inputs and never navigates', async () => {
  for (const locale of ['en', 'ru', 'fr', 'es', 'it', 'he']) {
    const h = harness(locale, conflict);
    await h.submit();
    const form = h.render();
    const copy = dictionary.default.content.emailAlreadyRegistered[locale];
    assert.equal(form.errors.email, copy, locale);
    assert.equal(h.alerts[0].message, copy, locale);
    assert.equal(h.alerts[0].type, 'error');
    assert.equal(form.values.email, 'author@example.test');
    assert.equal(form.values.userName, 'FreshAuthor');
    assert.equal(form.values.password, 'Password123!');
    assert.equal(h.navigations.length, 0);
    assert.equal(h.requests.length, 1);
  }
});

test('new email success still navigates to the localized waiting page', async () => {
  const h = harness('ru');
  await h.submit();
  assert.equal(h.navigations.length, 1);
  const target = new URL(h.navigations[0], 'http://localhost:3000');
  assert.equal(target.pathname, '/ru/email-verification');
  assert.equal(target.searchParams.get('email'), 'author@example.test');
  assert.equal(h.alerts.length, 0);
});

test('other codes/statuses keep their existing field and alert messages', async () => {
  for (const [status, code, fields] of [
    [409, 'USERNAME_UNAVAILABLE', { userName: 'Name unavailable' }],
    [503, 'EMAIL_ALREADY_REGISTERED', { email: 'Service unavailable' }],
  ]) {
    const h = harness('ru', {
      status,
      data: { error: { code, message: 'Original error', fields } },
    });
    await h.submit();
    const form = h.render();
    for (const [key, value] of Object.entries(fields)) assert.equal(form.errors[key], value);
    assert.equal(h.alerts[0].message, 'Original error');
    assert.equal(h.navigations.length, 0);
  }
});
