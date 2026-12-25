import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { createApp } from '../src/app/create-app';
import { readConfig } from '../src/config/env';
import { NotificationEventsService } from '../src/modules/notifications/notification-events.service';
import { PublicHttpError } from '../src/shared/public-http-error';

const origin = 'http://localhost:3000';

test('notification SSE sends private signals after commit and cleans up streams', async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const name = `notification_sse_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const directory = await mkdtemp(join(tmpdir(), 'notification-sse-'));
  let created = false;
  let data: Pool | undefined;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  const aborts: AbortController[] = [];
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    data = new Pool({ connectionString: url.toString(), max: 2 });
    await migrate(drizzle({ client: data }), {
      migrationsFolder: resolve(__dirname, '../../migrations'),
    });
    async function actor(index: number) {
      const {
        rows: [account],
      } = await data!.query(
        'INSERT INTO accounts(email,email_verified_at) VALUES($1,now()) RETURNING id',
        [`Sse${index}@example.test`],
      );
      await data!.query('INSERT INTO profiles(account_id,user_name) VALUES($1,$2)', [
        account.id,
        `Sse${index}`,
      ]);
      const secret = randomBytes(32).toString('base64url');
      await data!.query('INSERT INTO sessions(account_id,token_hash) VALUES($1,$2)', [
        account.id,
        createHash('sha256').update(secret).digest('hex'),
      ]);
      return { id: account.id as string, cookie: `session=${secret}` };
    }
    const owner = await actor(1);
    const stranger = await actor(2);
    const target = await actor(3);
    async function post() {
      const {
        rows: [row],
      } = await data!.query(
        "INSERT INTO posts(account_id,description) VALUES($1,'SSE post') RETURNING id",
        [owner.id],
      );
      return row.id as number;
    }
    app = await createApp({
      ...readConfig({ DATABASE_URL: url.toString(), PUBLIC_WEB_URL: origin }),
      postImagesDirectory: directory,
    });
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl();
    const base = `${host}/api/v1/notifications`;
    const events = app.get(NotificationEventsService);
    const headers = {
      Cookie: stranger.cookie,
      Origin: origin,
      'X-CSRF-Protection': '1',
      'Content-Type': 'application/json',
    };
    const like = (id: number, liked = true, cookie = stranger.cookie) =>
      fetch(`${host}/api/v1/posts/${id}/like`, {
        method: liked ? 'PUT' : 'DELETE',
        headers: { ...headers, Cookie: cookie },
      });
    const read = (id: number) =>
      fetch(base + '/mark-as-read', {
        method: 'PUT',
        headers: { ...headers, Cookie: owner.cookie },
        body: JSON.stringify({ ids: [id] }),
      });
    const list = async () =>
      (await (await fetch(base, { headers: { Cookie: owner.cookie } })).json()) as {
        items: { id: number }[];
        totalCount: number;
        notReadCount: number;
      };
    async function stream(cookie = owner.cookie) {
      const abort = new AbortController();
      aborts.push(abort);
      const connecting = setTimeout(() => abort.abort(), 5000);
      let response: Response;
      try {
        response = await fetch(base + '/stream', {
          headers: { Cookie: cookie },
          signal: abort.signal,
        });
      } finally {
        clearTimeout(connecting);
      }
      assert.equal(response.status, 200);
      assert.ok(response.headers.get('content-type')?.includes('text/event-stream'));
      const cache = response.headers
        .get('cache-control')
        ?.split(',')
        .map((part) => part.trim());
      for (const directive of ['private', 'no-store', 'no-transform'])
        assert.ok(cache?.includes(directive));
      assert.equal(response.headers.get('x-accel-buffering'), 'no');
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      async function next(timeout = 5000): Promise<{ type: string; data: string } | null> {
        const deadline = setTimeout(() => abort.abort(new Error('SSE event timeout')), timeout);
        try {
          while (true) {
            const boundary = buffer.indexOf(String.fromCharCode(10, 10));
            if (boundary >= 0) {
              const frame = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              const type = frame
                .split(String.fromCharCode(10))
                .find((line) => line.startsWith('event:'))
                ?.slice(6)
                .trim();
              if (type)
                return {
                  type,
                  data:
                    frame
                      .split(String.fromCharCode(10))
                      .find((line) => line.startsWith('data:'))
                      ?.slice(5)
                      .trim() ?? '',
                };
              continue;
            }
            const chunk = await reader.read();
            if (chunk.done) return null;
            buffer += decoder
              .decode(chunk.value, { stream: true })
              .replaceAll(String.fromCharCode(13), '');
          }
        } finally {
          clearTimeout(deadline);
        }
      }
      return { next, close: () => abort.abort() };
    }
    const tapAbort = new AbortController();
    aborts.push(tapAbort);
    let ownerChanges = 0;
    let strangerChanges = 0;
    events
      .open(owner.id, async () => {}, tapAbort.signal)
      .subscribe((event) => {
        if (event.type === 'changed') ownerChanges++;
      });
    events
      .open(stranger.id, async () => {}, tapAbort.signal)
      .subscribe((event) => {
        if (event.type === 'changed') strangerChanges++;
      });
    let notificationId: number;
    const id = await post();

    await t.test(
      'authentication precedes stream headers, ready follows subscription, and changed exposes only the new notification ID',
      async () => {
        for (const cookie of ['', 'session=bad']) {
          const response = await fetch(base + '/stream', { headers: { Cookie: cookie } });
          assert.equal(response.status, 401);
          assert.equal(response.headers.get('cache-control'), 'private, no-store');
          assert.equal(response.headers.get('content-type')?.includes('text/event-stream'), false);
        }
        const connection = await stream();
        assert.deepEqual(await connection.next(), { type: 'ready', data: '{}' });
        assert.equal((await like(id)).status, 200);
        const changed = await connection.next();
        const stored = await list();
        assert.equal(stored.totalCount, 1);
        notificationId = stored.items[0].id;
        assert.deepEqual(changed, {
          type: 'changed',
          data: JSON.stringify({ notificationId }),
        });
        assert.equal(ownerChanges, 1);
        assert.equal(strangerChanges, 0);
        connection.close();
      },
    );

    await t.test(
      'self-like, retries, unlike and re-like do not emit a new notification signal',
      async () => {
        for (const [liked, cookie] of [
          [true, owner.cookie],
          [true, stranger.cookie],
          [false, stranger.cookie],
          [true, stranger.cookie],
        ] as const)
          assert.equal((await like(id, liked, cookie)).status, 200);
        assert.equal(ownerChanges, 1);
        assert.equal(strangerChanges, 0);
      },
    );

    await t.test('read changes reach both tabs while repeated reads emit nothing', async () => {
      const one = await stream();
      const two = await stream();
      await one.next();
      await two.next();
      assert.equal((await read(notificationId)).status, 204);
      assert.deepEqual(await one.next(), { type: 'changed', data: '{}' });
      assert.deepEqual(await two.next(), { type: 'changed', data: '{}' });
      assert.equal(ownerChanges, 2);
      assert.equal((await read(notificationId)).status, 204);
      assert.equal(ownerChanges, 2);
      assert.equal((await list()).notReadCount, 0);
      one.close();
      two.close();
    });

    await t.test('rolled back notifications and failed read updates emit no signals', async () => {
      const nextId = await post();
      await data!.query(
        "CREATE FUNCTION fail_sse_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test notification failure'; END; $$",
      );
      await data!.query(
        'CREATE TRIGGER fail_sse_notification BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_sse_notification()',
      );
      try {
        assert.equal((await like(nextId)).status, 500);
      } finally {
        await data!.query('DROP TRIGGER fail_sse_notification ON notifications');
      }
      assert.equal(ownerChanges, 2);
      assert.equal((await like(nextId)).status, 200);
      const fresh = (await list()).items[0].id;
      await data!.query(
        "CREATE FUNCTION fail_sse_read() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test read failure'; END; $$",
      );
      await data!.query(
        'CREATE TRIGGER fail_sse_read BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION fail_sse_read()',
      );
      try {
        assert.equal((await read(fresh)).status, 500);
      } finally {
        await data!.query('DROP TRIGGER fail_sse_read ON notifications');
      }
      assert.equal(ownerChanges, 3);
    });

    await t.test(
      'reconnection starts ready and REST returns persisted missed history',
      async () => {
        const connection = await stream();
        assert.deepEqual(await connection.next(), { type: 'ready', data: '{}' });
        assert.equal((await list()).totalCount, 2);
        connection.close();
      },
    );

    await t.test(
      'account stream limit returns JSON before SSE and abort releases a reservation',
      async () => {
        const reservations = Array.from({ length: 10 }, () => new AbortController());
        for (const abort of reservations) {
          aborts.push(abort);
          events.open(target.id, async () => {}, abort.signal);
        }
        const refused = await fetch(base + '/stream', { headers: { Cookie: target.cookie } });
        assert.equal(refused.status, 429);
        assert.equal(refused.headers.get('content-type')?.includes('text/event-stream'), false);
        reservations[0].abort();
        const accepted = await stream(target.cookie);
        assert.deepEqual(await accepted.next(), { type: 'ready', data: '{}' });
        accepted.close();
        reservations.forEach((abort) => abort.abort());
      },
    );

    await t.test('heartbeat closes a revoked session without renewing it', async () => {
      const before = (
        await data!.query('SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1', [
          target.id,
        ])
      ).rows;
      const connection = await stream(target.cookie);
      assert.deepEqual(await connection.next(), { type: 'ready', data: '{}' });
      await data!.query('UPDATE sessions SET revoked_at=now() WHERE account_id=$1', [target.id]);
      assert.equal(await connection.next(35_000), null);
      assert.deepEqual(
        (
          await data!.query('SELECT last_active_at,expires_at FROM sessions WHERE account_id=$1', [
            target.id,
          ])
        ).rows,
        before,
      );
    });
  } finally {
    aborts.forEach((abort) => abort.abort());
    await app?.close();
    await data?.end();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test('stream registry bounds global reservations and releases all resources on shutdown', () => {
  const events = new NotificationEventsService();
  const aborts = Array.from({ length: 1000 }, () => new AbortController());
  for (let n = 0; n < aborts.length; n++)
    events.open(`user${Math.floor(n / 10)}`, async () => {}, aborts[n].signal);
  assert.throws(
    () => events.open('overflow', async () => {}, new AbortController().signal),
    (error) => error instanceof PublicHttpError && error.getStatus() === 503,
  );
  aborts[0].abort();
  const replacement = new AbortController();
  events.open('replacement', async () => {}, replacement.signal);
  events.beforeApplicationShutdown();
  assert.throws(
    () => events.open('closed', async () => {}, new AbortController().signal),
    (error) => error instanceof PublicHttpError && error.getStatus() === 503,
  );
  aborts.forEach((abort) => abort.abort());
  replacement.abort();
});


test('heartbeat stays below the proxy idle budget and still closes revoked sessions', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const events = new NotificationEventsService(), abort = new AbortController();
  const frames: unknown[] = []; let revoked = false, checks = 0, closed = false;
  const subscription = events.open('heartbeat-budget', async () => {
    checks++;
    if (revoked) throw new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }, abort.signal).subscribe({ next: event => frames.push(event), complete: () => { closed = true; } });
  try {
    await Promise.resolve();
    t.mock.timers.tick(15000);
    await Promise.resolve(); await Promise.resolve();
    assert.deepEqual(frames[1], { comment: 'keep-alive' }, 'a live comment precedes the 30s proxy deadline');
    assert.equal(checks, 2);
    revoked = true;
    t.mock.timers.tick(15000);
    await Promise.resolve(); await Promise.resolve();
    assert.equal(closed, true);
    const stoppedAt = checks;
    t.mock.timers.tick(30000);
    await Promise.resolve();
    assert.equal(checks, stoppedAt, 'closed stream releases its heartbeat');
  } finally { subscription.unsubscribe(); abort.abort(); events.beforeApplicationShutdown(); }
});


test('stream registration revalidates before emitting ready or private hints', async () => {
  const events=new NotificationEventsService();const abort=new AbortController();
  const frames:unknown[]=[];let closed=false, release!:()=>void;
  const gate=new Promise<void>(done=>{release=done;});
  const stream=events.open('reset-race',async()=>{await gate;},abort.signal).subscribe({next:event=>frames.push(event),complete:()=>{closed=true;}});
  events.changed('reset-race',1);assert.equal(frames.length,0);
  events.closeAccount('reset-race');release();await Promise.resolve();await Promise.resolve();
  assert.equal(closed,true);assert.equal(frames.length,0);stream.unsubscribe();
  const rejected=events.open('already-revoked',async()=>{throw new Error('test revoked');},abort.signal).subscribe({next:event=>frames.push(event)});
  await Promise.resolve();await Promise.resolve();assert.equal(frames.length,0);assert.equal(rejected.closed,true);
  abort.abort();events.beforeApplicationShutdown();
});
