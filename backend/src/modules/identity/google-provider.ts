import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { CodeChallengeMethod, OAuth2Client, type TokenPayload } from 'google-auth-library';
import { GOOGLE_OAUTH_CONFIG, type GoogleOAuthConfig } from '../../config/google-oauth-config';
import { PublicHttpError } from '../../shared/public-http-error';
import { validEmail } from './registration.validation';

export interface GoogleIdentity {
  sub: string;
  email: string;
}

function unavailable(): PublicHttpError {
  return new PublicHttpError(503, 'GOOGLE_OAUTH_UNAVAILABLE', 'Google sign-in is unavailable');
}

function invalidIdentity(): PublicHttpError {
  return new PublicHttpError(400, 'GOOGLE_IDENTITY_INVALID', 'The Google identity could not be verified');
}

function providerFailure(error: unknown): PublicHttpError {
  if (typeof error === 'object' && error !== null) {
    const failure = error as { code?: unknown; name?: unknown; response?: { status?: unknown } };
    const status = failure.response?.status;
    if (
      (typeof status === 'number' && (status >= 500 || status === 429)) ||
      ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNABORTED'].includes(
        String(failure.code),
      ) ||
      failure.name === 'AbortError' ||
      failure.name === 'TimeoutError' ||
      (failure.name === 'GaxiosError' && !failure.response)
    ) return unavailable();
  }
  return invalidIdentity();
}

@Injectable()
export class GoogleProvider {
  private readonly client: OAuth2Client | null;

  constructor(@Inject(GOOGLE_OAUTH_CONFIG) private readonly config: GoogleOAuthConfig | null) {
    this.client = config
      ? new OAuth2Client({
          clientId: config.clientId,
          clientSecret: config.clientSecret,
          redirectUri: config.callbackUrl,
          transporterOptions: { timeout: 10000 },
        })
      : null;
  }

  async createAuthorization(state: string): Promise<{
    authorizationUrl: string;
    codeVerifier: string;
    nonceHash: string;
  }> {
    if (!this.client || !this.config) throw unavailable();
    try {
      const { codeVerifier, codeChallenge } = await this.client.generateCodeVerifierAsync();
      if (!codeChallenge) throw unavailable();
      const nonce = randomBytes(32).toString('base64url');
      return {
        authorizationUrl: this.client.generateAuthUrl({
          scope: ['openid', 'email'],
          redirect_uri: this.config.callbackUrl,
          state,
          nonce,
          code_challenge_method: CodeChallengeMethod.S256,
          code_challenge: codeChallenge,
        }),
        codeVerifier,
        nonceHash: createHash('sha256').update(nonce).digest('hex'),
      };
    } catch {
      throw unavailable();
    }
  }

  async exchange(
    code: string,
    codeVerifier: string,
    expectedNonceHash: string,
  ): Promise<GoogleIdentity> {
    if (!this.client || !this.config) throw unavailable();
    if (!/^[a-f0-9]{64}$/.test(expectedNonceHash)) throw invalidIdentity();
    let payload: (TokenPayload & { nonce?: unknown }) | undefined;
    try {
      const { tokens } = await this.client.getToken({
        code,
        codeVerifier,
        redirect_uri: this.config.callbackUrl,
      });
      if (typeof tokens.id_token !== 'string' || !tokens.id_token) throw invalidIdentity();
      const ticket = await this.client.verifyIdToken({
        idToken: tokens.id_token,
        audience: this.config.clientId,
      });
      payload = ticket.getPayload();
    } catch (error) {
      throw providerFailure(error);
    }
    // The library verifies signature, issuer, audience and lifetime; these claims bind our flow.
    if (
      !payload ||
      typeof payload.nonce !== 'string' ||
      payload.nonce.length > 1024 ||
      !timingSafeEqual(
        createHash('sha256').update(payload.nonce).digest(),
        Buffer.from(expectedNonceHash, 'hex'),
      ) ||
      payload.email_verified !== true ||
      typeof payload.sub !== 'string' ||
      payload.sub.length < 1 ||
      payload.sub.length > 255 ||
      /[\s\u0000-\u001f\u007f]/u.test(payload.sub) ||
      (payload.azp !== undefined && payload.azp !== this.config.clientId) ||
      !validEmail(payload.email)
    ) throw invalidIdentity();
    return { sub: payload.sub, email: payload.email };
  }
}
