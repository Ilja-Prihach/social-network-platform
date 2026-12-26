import { PublicHttpError } from '../../shared/public-http-error';
import { validEmail, validPassword } from './registration.validation';

export const recoveryLocales = ['en', 'ru', 'he', 'fr', 'es', 'it'] as const;
export const invalidRecovery = () =>
  new PublicHttpError(400, 'INVALID_RECOVERY_CODE', 'The recovery link is invalid or expired');
const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the recovery fields');
const bodyObject = (body: unknown): Record<string, unknown> => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  return body as Record<string, unknown>;
};
export function validRecoveryCode(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(code) &&
    Buffer.from(code, 'base64url').toString('base64url') === code
  );
}
export function validateRecoveryRequest(body: unknown) {
  const input = bodyObject(body);
  if (
    !validEmail(input.email) ||
    (input.locale !== undefined &&
      !recoveryLocales.includes(input.locale as (typeof recoveryLocales)[number])) ||
    (input.recaptcha !== undefined &&
      (typeof input.recaptcha !== 'string' || input.recaptcha.length > 4096))
  )
    throw invalid();
  return {
    email: input.email,
    locale: (input.locale ?? 'en') as (typeof recoveryLocales)[number],
    recaptcha: (input.recaptcha ?? '') as string,
  };
}
export function validateRecoveryCompletion(body: unknown) {
  const input = bodyObject(body);
  if (!validRecoveryCode(input.recoveryCode)) throw invalidRecovery();
  if (!validPassword(input.newPassword)) throw invalid();
  return { recoveryCode: input.recoveryCode, newPassword: input.newPassword };
}
