export const googleCookieName = (origin: string) => origin.startsWith('https:') ? '__Host-google_oauth' : 'google_oauth';

export function googleCookie(origin: string, secret?: string): string {
  return [
    `${googleCookieName(origin)}=${secret ?? ''}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
    ...(origin.startsWith('https:') ? ['Secure'] : []),
    `Max-Age=${secret ? 600 : 0}`,
    `Expires=${new Date(secret ? Date.now() + 600_000 : 0).toUTCString()}`,
  ].join('; ');
}
