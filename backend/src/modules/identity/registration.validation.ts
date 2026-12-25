import isEmail from 'validator/lib/isEmail';
import { PublicHttpError } from '../../shared/public-http-error';

export type RegistrationFields = Partial<Record<'email' | 'password' | 'userName', string>>;

export class AuthRequestError extends PublicHttpError {
  constructor(status: number, code: string, message: string, fields?: RegistrationFields) {
    super(status, code, message, fields);
  }
}

export interface PublicRegistrationInput {
  email: string;
  password: string;
  userName: string;
}

function objectBody(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new AuthRequestError(400, 'VALIDATION_ERROR', 'A JSON object is required');
  }
  return body as Record<string, unknown>;
}

export function validEmail(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    !Array.from(value).some((character) => {
      const point = character.charCodeAt(0);
      return point < 32 || point >= 127;
    }) &&
    isEmail(value, {
      require_tld: true,
      allow_display_name: false,
      allow_utf8_local_part: false,
      ignore_max_length: false,
    })
  );
}

export function validPassword(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    Buffer.byteLength(value, 'utf8') <= 1024 &&
    Buffer.from(value, 'utf8').toString('utf8') === value &&
    Array.from(value).length >= 8 &&
    /\p{L}/u.test(value) &&
    /\p{Nd}/u.test(value)
  );
}

export function validUserName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 3 &&
    value.length <= 30 &&
    !/[^A-Za-z0-9_]/.test(value)
  );
}

export function validateRegistration(body: unknown): PublicRegistrationInput {
  const input = objectBody(body);
  const fields: RegistrationFields = {};
  if (!validEmail(input.email)) fields.email = 'Enter a valid email address using ASCII characters';
  if (!validUserName(input.userName)) {
    fields.userName = 'Use 3–30 Latin letters, digits or underscores';
  }
  if (!validPassword(input.password)) {
    fields.password =
      'Use at least 8 characters with a letter and a digit, within 1024 UTF-8 bytes';
  }
  if (Object.keys(fields).length > 0) {
    throw new AuthRequestError(400, 'VALIDATION_ERROR', 'Check the registration fields', fields);
  }
  // Construct a fresh command: caller-provided URLs and unrelated fields are never forwarded.
  return {
    email: input.email as string,
    password: input.password as string,
    userName: input.userName as string,
  };
}

export function validateEmailResend(body: unknown): { email: string } {
  const input = objectBody(body);
  if (!validEmail(input.email)) {
    throw new AuthRequestError(
      400,
      'VALIDATION_ERROR',
      'Enter a valid email address using ASCII characters',
      {
        email: 'Enter a valid email address using ASCII characters',
      },
    );
  }
  return { email: input.email };
}

export function validateConfirmation(body: unknown): { confirmationCode: string } {
  const input = objectBody(body);
  const code = input.confirmationCode;
  if (
    typeof code !== 'string' ||
    code.length !== 43 ||
    /[^A-Za-z0-9_-]/.test(code) ||
    Buffer.from(code, 'base64url').toString('base64url') !== code
  ) {
    throw new AuthRequestError(
      400,
      'INVALID_CONFIRMATION',
      'The confirmation link is invalid or expired',
    );
  }
  return { confirmationCode: code };
}
