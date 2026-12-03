import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { validEmail } from './registration.validation';

export const SESSION_ORIGIN = Symbol('SESSION_ORIGIN');

export function sessionCookieName(origin: string): string {
  return origin.startsWith('https:') ? '__Host-session' : 'session';
}

export function readSessionSecret(header: string | undefined, name: string): string | undefined {
  const values = (header ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
    .map((part) => part.slice(name.length + 1));
  if (values.length !== 1) return undefined;
  const secret = values[0];
  if (
    secret.length !== 43 ||
    /[^A-Za-z0-9_-]/.test(secret) ||
    Buffer.from(secret, 'base64url').toString('base64url') !== secret
  )
    return undefined;
  return secret;
}

export function sessionCookie(origin: string, secret?: string, expiresAt = new Date(0)): string {
  const maxAge = secret ? Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)) : 0;
  return [
    `${sessionCookieName(origin)}=${secret ?? ''}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    ...(origin.startsWith('https:') ? ['Secure'] : []),
    `Max-Age=${maxAge}`,
    `Expires=${expiresAt.toUTCString()}`,
  ].join('; ');
}

export function assertSessionOrigin(headers: IncomingHttpHeaders, origin: string): void {
  if (headers.origin !== origin || headers['x-csrf-protection'] !== '1') {
    throw new PublicHttpError(403, 'CSRF_REJECTED', 'Request origin is not allowed');
  }
}

export function assertSessionMutation(headers: IncomingHttpHeaders, origin: string): void {
  assertSessionOrigin(headers, origin);
  const contentType = headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new PublicHttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'A JSON request is required');
  }
}

export function validateLogin(body: unknown): { email: string; password: string } {
  const input =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  if (
    !validEmail(input.email) ||
    typeof input.password !== 'string' ||
    !input.password ||
    Buffer.byteLength(input.password, 'utf8') > 1024 ||
    Buffer.from(input.password, 'utf8').toString('utf8') !== input.password
  )
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the email and password');
  return { email: input.email, password: input.password };
}
