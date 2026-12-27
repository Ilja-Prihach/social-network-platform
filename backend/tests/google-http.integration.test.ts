import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { GoogleProvider } from '../src/modules/identity/google-provider';
import { PasswordHasher } from '../src/modules/identity/password-hasher';
import { googleCookie, googleCookieName } from '../src/modules/identity/google-http';
import { PublicHttpError } from '../src/shared/public-http-error';
import { discoveryFixture } from './discovery.fixture';

test('Google intent cookie has host-only HTTPS attributes and an independent name', () => {
  assert.equal(googleCookieName('https://social.example'), '__Host-google_oauth');
  const cookie = googleCookie('https://social.example', 'opaque');
  assert.match(cookie, /^__Host-google_oauth=opaque;/);
  assert.match(cookie, /Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=600;/);
  assert.doesNotMatch(cookie, /Domain=/);
  assert.match(googleCookie('https://social.example'), /Max-Age=0/);
  assert.doesNotMatch(googleCookie('http://localhost:3000', 'opaque'), /Secure/);
});

test('Google HTTP owns provider exchange, browser cookies and private redirects', async (t) => {
  const f = await discoveryFixture();
  const origin = 'http://localhost:3000';
  const cfg = readConfig({ DATABASE_URL: f.db.options.connectionString!, PUBLIC_WEB_URL: origin,
    GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
  const directory = await mkdtemp(join(tmpdir(), 'google-http-'));
  const app = await createApp({ ...cfg, postImagesDirectory: directory });
  const closing: Promise<void>[] = [];
  app.get(DatabaseService).pool.on('connect', (client) => closing.push(new Promise<void>((done) => client.once('end', done))));
  const originalExchange = GoogleProvider.prototype.exchange;
  let exchanges = 0;
  GoogleProvider.prototype.exchange = async (code) => {
    exchanges++;
    if (code === 'provider-failure') throw new PublicHttpError(503, 'GOOGLE_OAUTH_UNAVAILABLE', 'Unavailable');
    return { sub: code === 'link-code' ? 'link-sub' : 'new-sub', email: code === 'link-code' ? 'FeedOwner@example.test' : 'GoogleHTTP@example.test' };
  };
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1/auth/google`;
    const post = (path: string, body: unknown, cookie?: string, from = origin, csrf = '1') => fetch(`${base}/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from, 'X-CSRF-Protection': csrf,
        ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body), redirect: 'manual',
    });
    const start = async (locale = 'ru', previous?: string) => {
      const response = await post('start', { locale }, previous);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.deepEqual(Object.keys(data), ['authorizationUrl']);
      const url = new URL(data.authorizationUrl);
      assert.equal(url.origin, 'https://accounts.google.com');
      assert.equal(url.searchParams.get('redirect_uri'), `${origin}/api/v1/auth/google/callback`);
      assert.equal(url.searchParams.get('scope'), 'openid email');
      const cookie = response.headers.getSetCookie()[0];
      assert.match(cookie, /^google_oauth=[A-Za-z0-9_-]{43};/);
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      assert.match(cookie, /Max-Age=600/);
      assert.match(response.headers.get('cache-control')!, /no-store/);
      return { cookie: cookie.split(';')[0], state: url.searchParams.get('state')! };
    };
    const callback = (params: string, cookie?: string) => fetch(`${base}/callback?${params}`, {
      redirect: 'manual', headers: cookie ? { Cookie: cookie } : {},
    });
    const outcome = (response: Response) => {
      assert.equal(response.status, 302);
      assert.match(response.headers.get('cache-control')!, /no-store/);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
      const target = new URL(response.headers.get('location')!);
      assert.equal(target.origin, origin);
      assert.deepEqual([...target.searchParams.keys()], ['result']);
      return target;
    };

    await t.test('missing configuration and untrusted mutations do not create an intent', async () => {
      const missing = await fetch(`${f.base}/auth/google/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'X-CSRF-Protection': '1' }, body: JSON.stringify({ locale: 'ru' }) });
      assert.equal(missing.status, 503);
      assert.equal(missing.headers.get('set-cookie'), null);
      assert.equal((await post('start', { locale: 'ru' }, undefined, 'https://evil.test')).status, 403);
      assert.equal((await post('start', { locale: 'ru' }, undefined, origin, '')).status, 403);
      assert.equal((await post('start', { locale: 'xx' })).status, 400);
      assert.equal((await f.db.query('SELECT 1 FROM google_oauth_intents')).rowCount, 0);
    });
    await t.test('wrong browser and duplicate callback params never exchange; valid callback sets only HttpOnly session', async () => {
      const flow = await start();
      assert.equal(outcome(await callback(`code=ok&state=${flow.state}`)).searchParams.get('result'), 'expired');
      assert.equal(outcome(await callback(`code=ok&state=${flow.state}&state=${flow.state}`, flow.cookie)).searchParams.get('result'), 'failed');
      assert.equal(exchanges, 0);
      const response = await callback(`code=ok&state=${flow.state}`, flow.cookie);
      const target = outcome(response);
      assert.equal(target.pathname, '/ru/oauth/google');
      assert.equal(target.searchParams.get('result'), 'success');
      const cookies = response.headers.getSetCookie();
      const session = cookies.find((cookie) => cookie.startsWith('session='))!;
      assert.match(session, /HttpOnly/);
      assert.ok(cookies.some((cookie) => cookie.startsWith('google_oauth=;') && cookie.includes('Max-Age=0')));
      assert.equal((await fetch(`${await app.getUrl()}/api/v1/auth/me`, { headers: { Cookie: session.split(';')[0] } })).status, 200);
      assert.equal(exchanges, 1);
      assert.equal(outcome(await callback(`code=ok&state=${flow.state}`, flow.cookie)).searchParams.get('result'), 'expired');
      assert.equal(exchanges, 1);
    });
    await t.test('cancellation and provider error return only a locale outcome without changing existing session', async () => {
      for (const [query, result] of [['error=access_denied', 'cancelled'], ['code=provider-failure', 'failed']]) {
        const flow = await start('he');
        const response = await callback(`${query}&state=${flow.state}`, `${flow.cookie}; ${f.owner.headers.Cookie}`);
        const target = outcome(response);
        assert.equal(target.pathname, '/he/oauth/google');
        assert.equal(target.searchParams.get('result'), result);
        assert.equal(response.headers.getSetCookie().some((cookie) => cookie.startsWith('session=')), false);
      }
    });
    await t.test('a new start replaces only the prior browser attempt and expired callbacks never exchange', async () => {
      const prior = await start();
      const current = await start('it', prior.cookie);
      const before = exchanges;
      assert.equal(outcome(await callback(`code=ok&state=${prior.state}`, prior.cookie)).searchParams.get('result'), 'expired');
      await f.db.query(`UPDATE google_oauth_intents SET created_at=now()-interval '12 minutes',expires_at=now()-interval '2 minutes'
        WHERE state_hash=encode(sha256($1::bytea),'hex')`, [current.state]);
      assert.equal(outcome(await callback(`code=ok&state=${current.state}`, current.cookie)).searchParams.get('result'), 'expired');
      assert.equal(exchanges, before);
      const invalid = outcome(await callback('code=ok&redirect_url=https://evil.test'));
      assert.equal(invalid.searchParams.get('result'), 'failed');
    });
    await t.test('existing email exposes only cookie-bound email and demands password plus CSRF to link', async () => {
      const flow = await start('fr');
      const response = await callback(`code=link-code&state=${flow.state}`, flow.cookie);
      assert.equal(outcome(response).searchParams.get('result'), 'link');
      assert.equal(response.headers.get('set-cookie'), null);
      const absent = await fetch(`${base}/link`);
      assert.equal(absent.status, 400);
      const read = await fetch(`${base}/link`, { headers: { Cookie: flow.cookie } });
      assert.deepEqual(await read.json(), { email: 'FeedOwner@example.test' });
      assert.match(read.headers.get('cache-control')!, /private.*no-store/);
      assert.equal((await post('link', { password: 'wrong' }, flow.cookie, 'https://evil.test')).status, 403);
      const wrong = await post('link', { password: 'wrong' }, flow.cookie);
      assert.equal(wrong.status, 400);
      assert.equal((await wrong.json()).error.code, 'GOOGLE_LINK_PASSWORD_INVALID');
      const password = 'GoogleHttpLinkPassword1';
      await f.db.query('INSERT INTO password_credentials(account_id,password_hash) VALUES($1,$2)',
        [f.owner.id, await app.get(PasswordHasher).hash(password)]);
      const linked = await post('link', { password }, `${flow.cookie}; ${f.owner.headers.Cookie}`);
      assert.equal(linked.status, 204);
      assert.equal(await linked.text(), '');
      const session = linked.headers.getSetCookie().find((cookie) => cookie.startsWith('session='))!;
      assert.match(session, /HttpOnly/);
      const me = await fetch(`${await app.getUrl()}/api/v1/auth/me`, { headers: { Cookie: session.split(';')[0] } });
      assert.equal((await me.json()).userId, f.owner.id);
      assert.equal((await fetch(`${base}/link`, { headers: { Cookie: flow.cookie } })).status, 400);
    });
  } finally {
    GoogleProvider.prototype.exchange = originalExchange;
    await app.close();
    await Promise.all(closing);
    await f.close();
    await rm(directory, { recursive: true, force: true });
  }
});
