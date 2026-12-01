import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AuthRequestError,
  validateConfirmation,
  validateEmailResend,
  validateRegistration,
} from '../src/modules/identity/registration.validation';
import { RegistrationLimiter } from '../src/modules/identity/registration-limiter';
import { validateProfileUpdate } from '../src/modules/identity/profile.validation';
import { PublicHttpError } from '../src/shared/public-http-error';

const validInput = { email: 'User@Example.test', userName: 'Test_User', password: 'пароль12' };

test('profile validation keeps selector codes, clears optional fields and rejects unsafe input', () => {
  const input = { userName: ' User_123 ', firstName: ' Иван ', lastName: ' Иванов ' };
  assert.deepEqual(validateProfileUpdate(input), {
    userName: 'User_123',
    firstName: 'Иван',
    lastName: 'Иванов',
    country: null,
    city: null,
    region: '',
    dateOfBirth: null,
    aboutMe: '',
  });
  assert.equal(
    validateProfileUpdate({ ...input, country: 'belarus', city: 'minsk' }).city,
    'minsk',
  );
  assert.equal(validateProfileUpdate({ ...input, aboutMe: '🙂'.repeat(200) }).aboutMe.length, 400);
  for (const body of [
    null,
    [],
    'invalid',
    { ...input, accountId: 'other' },
    { ...input, email: 'other@example.test' },
    { ...input, userName: 'a' },
    { ...input, firstName: '  ' },
    { ...input, lastName: '\0' },
    { ...input, firstName: '\ud800' },
    { ...input, aboutMe: 'x'.repeat(201) },
    { ...input, country: 'Беларусь' },
    { ...input, city: 'minsk' },
    { ...input, country: 'poland', city: 'minsk' },
    { ...input, country: 'toString' },
  ])
    assert.throws(
      () => validateProfileUpdate(body),
      (error: unknown) => error instanceof PublicHttpError && error.getStatus() === 400,
    );
});

test('profile birth date checks actual calendar dates and the UTC thirteenth birthday', () => {
  const input = { userName: 'Date_User', firstName: 'First', lastName: 'Last' };
  const today = new Date('2026-12-01T00:00:00Z');
  for (const dateOfBirth of [
    '2023-02-29',
    '2013-12-02',
    '2099-01-01',
    '0000-01-01',
    '2000-02-29T00:00:00.000Z',
  ])
    assert.throws(
      () => validateProfileUpdate({ ...input, dateOfBirth }, today),
      (error: unknown) => {
        assert.ok(error instanceof PublicHttpError);
        const body = error.getResponse() as { error: { fields?: Record<string, string> } };
        return error.getStatus() === 400 && Boolean(body.error.fields?.dateOfBirth);
      },
    );
  assert.equal(
    validateProfileUpdate({ ...input, dateOfBirth: '2013-12-01' }, today).dateOfBirth,
    '2013-12-01',
  );
  assert.equal(
    validateProfileUpdate({ ...input, dateOfBirth: '2000-02-29' }, today).dateOfBirth,
    '2000-02-29',
  );
  assert.equal(validateProfileUpdate({ ...input, dateOfBirth: null }, today).dateOfBirth, null);
});

function errorBody(error: unknown): { error: { code: string; fields?: Record<string, string> } } {
  assert.ok(error instanceof AuthRequestError);
  return error.getResponse() as { error: { code: string; fields?: Record<string, string> } };
}

test('registration validation preserves email/password and strips caller-controlled extras', () => {
  assert.deepEqual(
    validateRegistration({ ...validInput, baseUrl: 'https://attacker.test', ignored: 'field' }),
    validInput,
  );
  const password = ' пароль12 ';
  assert.equal(validateRegistration({ ...validInput, password }).password, password);
  assert.equal(
    validateRegistration({ ...validInput, email: 'user@example.test' }).email,
    'user@example.test',
  );
  assert.equal(
    validateRegistration({ ...validInput, email: '"User@host"@EXAMPLE.TEST' }).email,
    '"User@host"@EXAMPLE.TEST',
  );
  assert.equal(
    validateRegistration({ ...validInput, email: 'User@xn--e1afmkfd.xn--p1ai' }).email,
    'User@xn--e1afmkfd.xn--p1ai',
  );
});

test('registration validation rejects malformed bodies with safe field errors', () => {
  for (const body of [undefined, null, [], 'text', 1, true]) {
    assert.throws(
      () => validateRegistration(body),
      (error) => errorBody(error).error.code === 'VALIDATION_ERROR',
    );
  }
  for (const email of [
    '',
    ' user@example.test',
    'user@example.test ',
    'user@example',
    'Display <user@example.test>',
    'user\n@example.test',
    'пользователь@example.test',
    'User@пример.рф',
  ]) {
    assert.throws(
      () => validateRegistration({ ...validInput, email }),
      (error) => Boolean(errorBody(error).error.fields?.email),
    );
  }
  for (const userName of ['', 'ab', 'a'.repeat(31), 'user-name', 'User name', 'abc\n', 'имя']) {
    assert.throws(
      () => validateRegistration({ ...validInput, userName }),
      (error) => Boolean(errorBody(error).error.fields?.userName),
    );
  }
});

test('password validation uses Unicode code points, letters/digits and bounded exact UTF-8', () => {
  for (const password of [
    '',
    'abc1234',
    'abcdefgh',
    '12345678',
    'a'.repeat(1024) + '1',
    'я'.repeat(512) + '1',
    'abc1234\ud800',
    '𐐀123456',
  ]) {
    assert.throws(
      () => validateRegistration({ ...validInput, password }),
      (error) => Boolean(errorBody(error).error.fields?.password),
    );
  }
  assert.equal(validateRegistration({ ...validInput, password: '𐐀1234567' }).password, '𐐀1234567');
  assert.equal(validateRegistration({ ...validInput, password: 'пароль١٢' }).password, 'пароль١٢');
  assert.equal(
    validateRegistration({ ...validInput, password: 'a'.repeat(1023) + '1' }).password.length,
    1024,
  );
});

test('resend validation preserves exact address and confirmation requires canonical 32-byte secret', () => {
  assert.deepEqual(
    validateEmailResend({ email: validInput.email, baseUrl: 'https://attacker.test' }),
    { email: validInput.email },
  );
  assert.throws(() => validateEmailResend({ email: 'bad' }), AuthRequestError);
  const confirmationCode = Buffer.alloc(32).toString('base64url');
  assert.deepEqual(validateConfirmation({ confirmationCode }), { confirmationCode });
  for (const value of [
    null,
    '',
    confirmationCode + '\n',
    confirmationCode + '=',
    confirmationCode.slice(0, -1) + 'B',
    'a'.repeat(44),
    1,
  ]) {
    assert.throws(
      () => validateConfirmation({ confirmationCode: value }),
      (error) => errorBody(error).error.code === 'INVALID_CONFIRMATION',
    );
  }
});

test('registration limiter isolates action/client keys, expires windows and caps key storage', () => {
  const limiter = new RegistrationLimiter();
  limiter.check('registration:client', 2, 0);
  limiter.check('registration:client', 2, 1);
  assert.throws(
    () => limiter.check('registration:client', 2, 2),
    (error) => {
      assert.ok(error instanceof AuthRequestError);
      assert.equal(error.getStatus(), 429);
      return errorBody(error).error.code === 'RATE_LIMITED';
    },
  );
  limiter.check('registration:other', 2, 2);
  limiter.check('resend:client', 2, 2);
  limiter.check('registration:client', 2, 60000);

  const bounded = new RegistrationLimiter();
  for (let index = 0; index < 10000; index++) bounded.check(`client:${index}`, 1, 0);
  assert.throws(() => bounded.check('overflow', 1, 0), AuthRequestError);
  bounded.check('overflow', 1, 60000);
});
