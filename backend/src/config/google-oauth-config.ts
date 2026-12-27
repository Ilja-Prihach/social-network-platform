export const GOOGLE_OAUTH_CONFIG = 'GOOGLE_OAUTH_CONFIG';

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  webOrigin: string;
  callbackUrl: string;
}

export function readGoogleOAuthConfig(
  env: NodeJS.ProcessEnv,
  webOrigin?: string,
): GoogleOAuthConfig | undefined {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  if (clientId === undefined && clientSecret === undefined) return undefined;
  const valid = (value: string | undefined): value is string =>
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 1024 &&
    Array.from(value).every((character) => {
      const point = character.charCodeAt(0);
      return point > 32 && point < 127;
    });
  if (!valid(clientId) || !valid(clientSecret) || !webOrigin)
    throw new Error(
      'Google OAuth requires valid GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_WEB_URL',
    );
  return {
    clientId,
    clientSecret,
    webOrigin,
    callbackUrl: new URL('/api/v1/auth/google/callback', webOrigin).href,
  };
}
