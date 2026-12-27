import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import {
  LoginTicket,
  OAuth2Client,
  type Credentials,
  type GetTokenOptions,
  type TokenPayload,
  type VerifyIdTokenOptions,
} from 'google-auth-library';
import { type GoogleOAuthConfig } from '../src/config/google-oauth-config';
import { GoogleProvider } from '../src/modules/identity/google-provider';
import { PublicHttpError } from '../src/shared/public-http-error';

const config: GoogleOAuthConfig = {
  clientId: 'test-client.apps.googleusercontent.com',
  clientSecret: 'test-client-secret',
  webOrigin: 'https://social.example.test',
  callbackUrl: 'https://social.example.test/api/v1/auth/google/callback',
};
const nonce = 'one-time-nonce';
const nonceHash = createHash('sha256').update(nonce).digest('hex');
const claims = {
  iss: 'https://accounts.google.com',
  aud: config.clientId,
  iat: 1700000000,
  exp: 1700003600,
  sub: 'google-subject',
  email: 'User@example.test',
  email_verified: true,
  nonce,
};
const sensitive = 'secret-code secret-jwt test-client-secret secret-access secret-refresh';

function publicError(code: string, status = 400) {
  return (error: unknown): boolean => {
    assert.ok(error instanceof PublicHttpError);
    assert.equal(error.getStatus(), status);
    const body = error.getResponse() as { error: { code: string } };
    assert.equal(body.error.code, code);
    for (const secret of sensitive.split(' ')) {
      assert.equal(JSON.stringify(error).includes(secret), false);
      assert.equal(error.stack?.includes(secret), false);
    }
    assert.equal(error.cause, undefined);
    return true;
  };
}

function boundary(t: TestContext, payload: Record<string, unknown> | undefined = claims) {
  const tokenCall = t.mock.method(OAuth2Client.prototype, 'getToken', async (): Promise<{ tokens: Credentials }> => ({
    tokens: {
      id_token: 'secret-jwt',
      access_token: 'secret-access',
      refresh_token: 'secret-refresh',
    },
  }));
  const verifyCall = t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () =>
    new LoginTicket(undefined, payload as unknown as TokenPayload | undefined),
  );
  return { tokenCall, verifyCall, provider: new GoogleProvider(config) };
}

test('disabled Google rejects both entry points with a sanitized unavailable error', async () => {
  const provider = new GoogleProvider(null);
  await assert.rejects(provider.createAuthorization('state'), publicError('GOOGLE_OAUTH_UNAVAILABLE', 503));
  await assert.rejects(provider.exchange('code', 'verifier', nonceHash), publicError('GOOGLE_OAUTH_UNAVAILABLE', 503));
});

test('authorization binds state, fixed callback, fresh nonce and S256 PKCE without offline scopes', async (t) => {
  const generate = t.mock.method(OAuth2Client.prototype, 'generateCodeVerifierAsync', async () => ({
    codeVerifier: 'library-verifier',
    codeChallenge: 'library-challenge',
  }));
  const provider = new GoogleProvider(config);
  const first = await provider.createAuthorization('state with & separators');
  const second = await provider.createAuthorization('another-state');
  assert.equal(generate.mock.callCount(), 2);
  const url = new URL(first.authorizationUrl);
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('client_id'), config.clientId);
  assert.equal(url.searchParams.get('redirect_uri'), config.callbackUrl);
  assert.equal(url.searchParams.get('state'), 'state with & separators');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email');
  assert.equal(url.searchParams.get('access_type'), null);
  assert.equal(url.searchParams.get('include_granted_scopes'), null);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), 'library-challenge');
  assert.equal(url.searchParams.get('client_secret'), null);
  const firstNonce = url.searchParams.get('nonce');
  assert.ok(firstNonce);
  assert.equal(Buffer.from(firstNonce, 'base64url').length, 32);
  assert.equal(first.nonceHash, createHash('sha256').update(firstNonce).digest('hex'));
  assert.notEqual(first.nonceHash, second.nonceHash);
  assert.equal(first.codeVerifier, 'library-verifier');
  assert.deepEqual(Object.keys(first).sort(), ['authorizationUrl', 'codeVerifier', 'nonceHash']);
});

test('exchange pins verifier, callback and audience, configures finite timeout and returns only identity', async (t) => {
  const { provider, tokenCall, verifyCall } = boundary(t);
  assert.deepEqual(await provider.exchange('secret-code', 'bound-verifier', nonceHash), {
    sub: 'google-subject', email: 'User@example.test',
  });
  assert.deepEqual(tokenCall.mock.calls[0].arguments[0] as GetTokenOptions, {
    code: 'secret-code', codeVerifier: 'bound-verifier', redirect_uri: config.callbackUrl,
  });
  assert.deepEqual(verifyCall.mock.calls[0].arguments[0] as VerifyIdTokenOptions, {
    idToken: 'secret-jwt', audience: config.clientId,
  });
  const client = tokenCall.mock.calls[0].this;
  assert.ok(client instanceof OAuth2Client);
  const timeout = client.transporter.defaults.timeout;
  assert.ok(typeof timeout === 'number' && timeout > 0 && timeout <= 10000);
  assert.deepEqual(client.credentials, {});
});

for (const [label, patch] of [
  ['missing nonce', { nonce: undefined }],
  ['nonce mismatch', { nonce: 'another-flow' }],
  ['non-string nonce', { nonce: 1 }],
  ['unverified email', { email_verified: false }],
  ['string verification', { email_verified: 'true' }],
  ['missing verification', { email_verified: undefined }],
  ['missing subject', { sub: undefined }],
  ['empty subject', { sub: '' }],
  ['blank subject', { sub: ' ' }],
  ['whitespace subject', { sub: 'bad subject' }],
  ['control subject', { sub: 'bad\u0000subject' }],
  ['oversized subject', { sub: 'x'.repeat(256) }],
  ['another presenter', { azp: 'another-client' }],
  ['invalid email', { email: 'invalid' }],
  ['missing email', { email: undefined }],
  ['email whitespace', { email: ' User@example.test' }],
  ['non-ASCII email', { email: 'Юзер@example.test' }],
] as const) {
  test(`exchange rejects ${label} after library verification`, async (t) => {
    const { provider } = boundary(t, { ...claims, ...patch });
    await assert.rejects(provider.exchange('code', 'verifier', nonceHash), publicError('GOOGLE_IDENTITY_INVALID'));
  });
}

test('exchange accepts the matching authorized presenter', async (t) => {
  const { provider } = boundary(t, { ...claims, azp: config.clientId });
  assert.equal((await provider.exchange('code', 'verifier', nonceHash)).sub, claims.sub);
});

test('exchange rejects malformed expected nonce hashes and missing token payload', async (t) => {
  const { provider, verifyCall } = boundary(t);
  for (const expected of ['', 'a'.repeat(63), 'z'.repeat(64), nonceHash.toUpperCase()]) {
    await assert.rejects(provider.exchange('code', 'verifier', expected), publicError('GOOGLE_IDENTITY_INVALID'));
  }
  verifyCall.mock.mockImplementation(async () => new LoginTicket());
  await assert.rejects(provider.exchange('code', 'verifier', nonceHash), publicError('GOOGLE_IDENTITY_INVALID'));
});

test('missing ID token fails before verification without returning access or refresh tokens', async (t) => {
  const { provider, tokenCall, verifyCall } = boundary(t);
  tokenCall.mock.mockImplementation(async () => ({ tokens: { access_token: 'secret-access' } }));
  await assert.rejects(provider.exchange('code', 'verifier', nonceHash), publicError('GOOGLE_IDENTITY_INVALID'));
  assert.equal(verifyCall.mock.callCount(), 0);
});

for (const stage of ['getToken', 'verifyIdToken'] as const) {
  test(`${stage} rejection never leaks Google code, token or secret`, async (t) => {
    const { provider } = boundary(t);
    t.mock.method(OAuth2Client.prototype, stage, async () => { throw new Error(sensitive); });
    await assert.rejects(provider.exchange('secret-code', 'verifier', nonceHash), publicError('GOOGLE_IDENTITY_INVALID'));
  });
  test(`${stage} network failure becomes a sanitized unavailable error`, async (t) => {
    const { provider } = boundary(t);
    t.mock.method(OAuth2Client.prototype, stage, async () => {
      throw Object.assign(new Error(sensitive), { code: 'ETIMEDOUT' });
    });
    await assert.rejects(provider.exchange('secret-code', 'verifier', nonceHash), publicError('GOOGLE_OAUTH_UNAVAILABLE', 503));
  });
}

test('authorization library failure is sanitized', async (t) => {
  t.mock.method(OAuth2Client.prototype, 'generateCodeVerifierAsync', async () => { throw new Error(sensitive); });
  await assert.rejects(new GoogleProvider(config).createAuthorization('state'), publicError('GOOGLE_OAUTH_UNAVAILABLE', 503));
});
