import { request as httpRequest } from 'node:http';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { AttachmentStorage } from '../src/modules/messaging/attachment-storage';
import { MessagingUploadsService } from '../src/modules/messaging/messaging-uploads.service';
import { MessagingForwardService } from '../src/modules/messaging/messaging-forward.service';
import { AttachmentCleanup } from '../src/modules/messaging/attachment-cleanup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { messagingFixture } from './messaging-context.fixture';
import { reserveAttachment } from '../src/modules/messaging/attachment-validation';

test('attachment policy rejects executable names, unsafe names and wrong size boundaries', () => {
  for (const name of [
    'app.exe',
    'run.sh',
    'code.js',
    'page.html',
    'draw.svg',
    'file.constructor',
    'file.__proto__',
    '../note.txt',
    'a\r\nb.txt',
  ])
    assert.throws(() => reserveAttachment({ id: randomUUID(), name, size: 10 }));
  assert.equal(
    reserveAttachment({ id: randomUUID(), name: 'video.mp4', size: 100 * 1024 * 1024 }).size,
    100 * 1024 * 1024,
  );
  assert.equal(
    reserveAttachment({ id: randomUUID(), name: 'photo.png', size: 20 * 1024 * 1024 }).size,
    20 * 1024 * 1024,
  );
  assert.throws(
    () => reserveAttachment({ id: randomUUID(), name: 'note.pdf', size: 20 * 1024 * 1024 + 1 }),
    { status: 413 },
  );
  assert.throws(
    () => reserveAttachment({ id: randomUUID(), name: 'video.mp4', size: 100 * 1024 * 1024 + 1 }),
    { status: 413 },
  );
});

test('uploads are actor-owned, retryable and opaque; cancellation never exposes other uploads', async () =>
  messagingFixture(async ({ actors, conversationId, request, app, pool }) => {
    const id = randomUUID(),
      body = Buffer.from('Private text');
    const reserve = () =>
      request(0, 'POST', `/conversations/${conversationId}/uploads`, {
        id,
        name: 'note.txt',
        size: body.length,
      });
    assert.equal((await reserve()).status, 200);
    assert.equal((await reserve()).status, 200);
    assert.equal((await request(1, 'GET', `/uploads/${id}`)).status, 404);
    assert.equal(
      (
        await request(2, 'POST', `/conversations/${conversationId}/uploads`, {
          id: randomUUID(),
          name: 'note.txt',
          size: body.length,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
          id,
          name: 'changed.txt',
          size: body.length,
        })
      ).status,
      409,
    );
    const upload = (actor: number, bytes: Buffer, origin = 'http://localhost:3000') =>
      fetch(`${awaitableHost}/api/v1/messaging/uploads/${id}`, {
        method: 'PUT',
        headers: {
          Cookie: actors[actor].cookie,
          Origin: origin,
          'X-CSRF-Protection': '1',
          'X-Expected-Viewer': actors[actor].id,
          'Content-Type': 'application/octet-stream',
        },
        body: new Uint8Array(bytes),
      });
    const awaitableHost = await app.getUrl();
    assert.equal((await upload(1, body)).status, 404);
    assert.equal((await upload(0, body, 'https://foreign.test')).status, 403);
    assert.equal((await upload(0, body)).status, 200);
    const status = await (await request(0, 'GET', `/uploads/${id}`)).json();
    assert.equal(status.ready, true);
    assert.equal(status.mimeType, 'text/plain');
    assert.equal((await request(0, 'DELETE', `/uploads/${id}`)).status, 200);
    assert.equal(
      (await pool.query('SELECT count(*)::int AS n FROM message_uploads WHERE id=$1', [id])).rows[0]
        .n,
      0,
    );
    const archiveId = randomUUID(),
      archive = Buffer.concat([
        Buffer.from('504b0304', 'hex'),
        Buffer.from('opaque archive with executable/script bytes; no inspection'),
      ]);
    assert.equal(
      (
        await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
          id: archiveId,
          name: 'opaque.zip',
          size: archive.length,
        })
      ).status,
      200,
    );
    const result = await fetch(`${awaitableHost}/api/v1/messaging/uploads/${archiveId}`, {
      method: 'PUT',
      headers: {
        Cookie: actors[0].cookie,
        Origin: 'http://localhost:3000',
        'X-CSRF-Protection': '1',
        'X-Expected-Viewer': actors[0].id,
        'Content-Type': 'application/octet-stream',
      },
      body: new Uint8Array(archive),
    });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).mimeType, 'application/zip');
  }));

test('native private media authenticates every GET/HEAD/range and archives remain download-only', async () =>
  messagingFixture(async ({ actors, conversationId, request, app }) => {
    const id = randomUUID(),
      bytes = Buffer.from('private attachment bytes');
    await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
      id,
      name: 'note.txt',
      size: bytes.length,
    });
    const host = await app.getUrl();
    assert.equal(
      (
        await fetch(`${host}/api/v1/messaging/uploads/${id}`, {
          method: 'PUT',
          headers: {
            Cookie: actors[0].cookie,
            Origin: 'http://localhost:3000',
            'X-CSRF-Protection': '1',
            'X-Expected-Viewer': actors[0].id,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array(bytes),
        })
      ).status,
      200,
    );
    const url = `${host}/api/v1/messaging/uploads/${id}/file?viewer=${actors[0].id}`;
    const get = (cookie: string, method = 'GET', range?: string) =>
      fetch(url, { method, headers: { Cookie: cookie, ...(range ? { Range: range } : {}) } });
    assert.equal((await get(actors[1].cookie)).status, 409);
    assert.equal((await fetch(url)).status, 401);
    const part = await get(actors[0].cookie, 'GET', 'bytes=0-6');
    assert.equal(part.status, 206);
    assert.equal(await part.text(), 'private');
    assert.match(part.headers.get('content-disposition')!, /^attachment;/);
    assert.match(part.headers.get('cache-control')!, /no-store/);
    const head = await get(actors[0].cookie, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(bytes.length));
    assert.equal(await head.text(), '');
    assert.equal((await get(actors[0].cookie, 'GET', 'bytes=10000-')).status, 416);
    assert.equal(
      (
        await fetch(url.replace(actors[0].id, actors[1].id), {
          headers: { Cookie: actors[1].cookie },
        })
      ).status,
      404,
    );
  }));

test('attachment-only sends claim ordered owner uploads atomically and retain canonical retry identity', async () =>
  messagingFixture(async ({ actors, conversationId, request, app, pool }) => {
    const host = await app.getUrl(),
      ids: string[] = [];
    for (const name of ['one.txt', 'two.txt']) {
      const id = randomUUID(),
        bytes = new TextEncoder().encode(name);
      ids.push(id);
      await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
        id,
        name,
        size: bytes.length,
      });
      assert.equal(
        (
          await fetch(`${host}/api/v1/messaging/uploads/${id}`, {
            method: 'PUT',
            headers: {
              Cookie: actors[0].cookie,
              Origin: 'http://localhost:3000',
              'X-CSRF-Protection': '1',
              'X-Expected-Viewer': actors[0].id,
              'Content-Type': 'application/octet-stream',
            },
            body: bytes,
          })
        ).status,
        200,
      );
    }
    const base = `/conversations/${conversationId}/messages`,
      body = { clientMessageId: randomUUID(), text: '', attachmentIds: ids };
    const [a, b] = await Promise.all([
      request(0, 'POST', base, body),
      request(0, 'POST', base, body),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const message = await a.json();
    assert.equal((await b.json()).id, message.id);
    assert.equal(message.attachments.length, 2);
    assert.equal(message.attachments[0].filename, 'one.txt');
    assert.deepEqual(Object.keys(message.attachments[0]).sort(), [
      'durationMs',
      'filename',
      'height',
      'id',
      'kind',
      'mimeType',
      'size',
      'waveform',
      'width',
    ]);
    assert.equal(
      (
        await pool.query('SELECT count(*)::int AS n FROM notifications WHERE message_id=$1', [
          message.id,
        ])
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await request(0, 'POST', base, { ...body, attachmentIds: [...ids].reverse() })).status,
      409,
    );
    assert.equal(
      (await request(1, 'POST', base, { ...body, clientMessageId: randomUUID() })).status,
      404,
    );
    assert.equal(
      (await request(0, 'POST', base, { ...body, clientMessageId: randomUUID() })).status,
      404,
    );
    assert.equal((await request(0, 'DELETE', `/uploads/${ids[0]}`)).status, 409);
    const uri = `${host}/api/v1/messaging/conversations/${conversationId}/messages/${message.id}/attachments/${message.attachments[0].id}?viewer=${actors[1].id}`;
    assert.equal((await fetch(uri, { headers: { Cookie: actors[1].cookie } })).status, 200);
    assert.equal(
      (
        await fetch(uri.replace(actors[1].id, actors[2].id), {
          headers: { Cookie: actors[2].cookie },
        })
      ).status,
      404,
    );
    await pool.query(
      "UPDATE message_uploads SET expires_at=now()-interval '1 day' WHERE id=ANY($1::uuid[])",
      [ids],
    );
    assert.equal(
      (await request(0, 'POST', base, body)).status,
      200,
      'canonical retry does not revalidate consumed/expired uploads',
    );
  }));

test('captions may be cleared only on media messages and replies never retain hidden filenames', async () =>
  messagingFixture(async ({ actors, conversationId, request, app, messages }) => {
    const id = randomUUID(),
      bytes = new TextEncoder().encode('media caption test'),
      base = `/conversations/${conversationId}/messages`;
    await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
      id,
      name: 'private-note.txt',
      size: bytes.length,
    });
    await fetch(`${await app.getUrl()}/api/v1/messaging/uploads/${id}`, {
      method: 'PUT',
      headers: {
        Cookie: actors[0].cookie,
        Origin: 'http://localhost:3000',
        'X-CSRF-Protection': '1',
        'X-Expected-Viewer': actors[0].id,
        'Content-Type': 'application/octet-stream',
      },
      body: bytes,
    });
    const source = await (
      await request(0, 'POST', base, {
        clientMessageId: randomUUID(),
        text: '',
        attachmentIds: [id],
      })
    ).json();
    const reply = await (
      await request(1, 'POST', base, {
        clientMessageId: randomUUID(),
        text: 'Reply',
        replyToId: source.id,
      })
    ).json();
    assert.equal(reply.replyTo.text, 'private-note.txt');
    assert.equal(
      (await request(0, 'PATCH', base + '/' + source.id, { text: 'Caption', expectedVersion: 0 }))
        .status,
      200,
    );
    assert.equal(
      (await request(0, 'PATCH', base + '/' + source.id, { text: '', expectedVersion: 1 })).status,
      200,
    );
    const plain = await messages.append(actors[0].id, conversationId, randomUUID(), 'Plain');
    assert.equal(
      (await request(0, 'PATCH', base + '/' + plain.id, { text: '', expectedVersion: 0 })).status,
      400,
    );
    await messages.remove(actors[1].id, conversationId, source.id, 'self');
    const history = await (await request(1, 'GET', base)).json();
    const quoted = history.items.find((m: { id: string }) => m.id === reply.id).replyTo;
    assert.equal(quoted.state, 'unavailable');
    assert.equal(quoted.text, null);
  }));

test('forwarded media has its own access path and survives source deletion until the last reference is removed', async () =>
  messagingFixture(async ({ actors, conversationId, request, app, messages, pool }) => {
    const host = await app.getUrl(),
      id = randomUUID(),
      bytes = new TextEncoder().encode('Forwarded private data');
    await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
      id,
      name: 'forward.txt',
      size: bytes.length,
    });
    await fetch(`${host}/api/v1/messaging/uploads/${id}`, {
      method: 'PUT',
      headers: {
        Cookie: actors[0].cookie,
        Origin: 'http://localhost:3000',
        'X-CSRF-Protection': '1',
        'X-Expected-Viewer': actors[0].id,
        'Content-Type': 'application/octet-stream',
      },
      body: bytes,
    });
    const source = await (
      await request(0, 'POST', `/conversations/${conversationId}/messages`, {
        clientMessageId: randomUUID(),
        text: '',
        attachmentIds: [id],
      })
    ).json();
    const target = await messages.getOrCreate(actors[0].id, actors[2].id),
      attempt = randomUUID();
    const forward = () =>
      request(0, 'POST', `/conversations/${target.id}/forward`, {
        clientMessageId: attempt,
        messageId: source.id,
      });
    const response = await forward();
    assert.equal(response.status, 200);
    const copy = await response.json();
    assert.equal(copy.attachments.length, 1);
    assert.notEqual(copy.attachments[0].id, source.attachments[0].id);
    const copyUrl = `${host}/api/v1/messaging/conversations/${target.id}/messages/${copy.id}/attachments/${copy.attachments[0].id}?viewer=${actors[2].id}`;
    await messages.remove(actors[0].id, conversationId, source.id, 'everyone');
    await app.get(AttachmentCleanup).processBatch();
    const downloaded = await fetch(copyUrl, { headers: { Cookie: actors[2].cookie } });
    assert.equal(downloaded.status, 200);
    assert.equal(await downloaded.text(), 'Forwarded private data');
    assert.equal((await forward()).status, 200);
    await messages.remove(actors[2].id, target.id, copy.id, 'self');
    assert.equal((await fetch(copyUrl, { headers: { Cookie: actors[2].cookie } })).status, 404);
    await messages.remove(actors[0].id, target.id, copy.id, 'everyone');
    await app.get(AttachmentCleanup).processBatch();
    await app.get(AttachmentCleanup).processBatch();
    assert.equal(
      (await pool.query('SELECT count(*)::int AS n FROM message_uploads WHERE id=$1', [id])).rows[0]
        .n,
      0,
    );
    const tombstone = await (
      await request(0, 'GET', `/conversations/${target.id}/messages`)
    ).json();
    assert.deepEqual(tombstone.items[0].attachments, []);
  }));

type AttachmentFixture = Parameters<Parameters<typeof messagingFixture>[0]>[0];
async function readyText(fixture: AttachmentFixture, name = 'ready.txt') {
  const { actors, conversationId, request, app } = fixture,
    id = randomUUID(),
    bytes = new TextEncoder().encode(name);
  assert.equal(
    (
      await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
        id,
        name,
        size: bytes.length,
      })
    ).status,
    200,
  );
  const response = await fetch(`${await app.getUrl()}/api/v1/messaging/uploads/${id}`, {
    method: 'PUT',
    headers: {
      Cookie: actors[0].cookie,
      Origin: 'http://localhost:3000',
      'X-CSRF-Protection': '1',
      'X-Expected-Viewer': actors[0].id,
      'Content-Type': 'application/octet-stream',
    },
    body: bytes,
  });
  assert.equal(response.status, 200);
  return id;
}

test('parallel cancellation uses one pool connection per transaction and pending quota stays bounded', async () =>
  messagingFixture(async (fixture) => {
    const { actors, conversationId, request, app, pool } = fixture;
    const ids = Array.from({ length: 5 }, () => randomUUID());
    for (const id of ids)
      assert.equal(
        (
          await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
            id,
            name: 'cancel.txt',
            size: 1,
          })
        ).status,
        200,
      );
    const service = app.get(MessagingUploadsService);
    const results = await Promise.all(ids.map((id) => service.remove(actors[0].id, id)));
    assert.ok(results.every((result) => result.ok));
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM message_uploads')).rows[0].n, 0);
    const pending = Array.from({ length: 20 }, () => randomUUID());
    for (const id of pending)
      assert.equal(
        (
          await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
            id,
            name: 'pending.txt',
            size: 1,
          })
        ).status,
        200,
      );
    assert.equal(
      (
        await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
          id: randomUUID(),
          name: 'overflow.txt',
          size: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
          id: pending[0],
          name: 'pending.txt',
          size: 1,
        })
      ).status,
      200,
    );
  }));

test('an HTTP upload abort never marks a partial blob ready and clears its staging directory', async () =>
  messagingFixture(async (fixture) => {
    const { actors, conversationId, request, app, pool } = fixture,
      id = randomUUID();
    await request(0, 'POST', `/conversations/${conversationId}/uploads`, {
      id,
      name: 'abort.txt',
      size: 65536,
    });
    const storage = app.get(AttachmentStorage),
      incoming = join(storage.directory, 'incoming');
    const outgoing = httpRequest(
      `${await app.getUrl()}/api/v1/messaging/uploads/${id}`,
      {
        method: 'PUT',
        headers: {
          Cookie: actors[0].cookie,
          Origin: 'http://localhost:3000',
          'X-CSRF-Protection': '1',
          'X-Expected-Viewer': actors[0].id,
          'Content-Type': 'application/octet-stream',
          'Content-Length': '65536',
        },
      },
      (response) => response.resume(),
    );
    outgoing.on('error', () => {});
    try {
      outgoing.write('first bytes');
      for (let i = 0; i < 100 && !(await readdir(incoming)).length; i++)
        await new Promise((resolve) => setTimeout(resolve, 5));
      assert.ok((await readdir(incoming)).length, 'request must have entered disk streaming');
      outgoing.destroy();
      for (let i = 0; i < 100 && (await readdir(incoming)).length; i++)
        await new Promise((resolve) => setTimeout(resolve, 5));
      assert.deepEqual(await readdir(incoming), []);
      assert.equal(
        (await pool.query('SELECT ready FROM message_uploads WHERE id=$1', [id])).rows[0].ready,
        false,
      );
    } finally {
      outgoing.destroy();
    }
  }));

test('ten mixed slots retain their order and an eleventh slot never creates a message', async () =>
  messagingFixture(async (fixture) => {
    const ids: string[] = [],
      names = Array.from({ length: 10 }, (_, i) => (i === 9 ? 'документ.txt' : `part-${i}.txt`));
    for (const name of names) ids.push(await readyText(fixture, name));
    const base = `/conversations/${fixture.conversationId}/messages`;
    assert.equal(
      (
        await fixture.request(0, 'POST', base, {
          clientMessageId: randomUUID(),
          text: '',
          attachmentIds: [...ids, randomUUID()],
        })
      ).status,
      400,
    );
    const response = await fixture.request(0, 'POST', base, {
      clientMessageId: randomUUID(),
      text: '',
      attachmentIds: ids,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(
      (await response.json()).attachments.map((file: { filename: string }) => file.filename),
      names,
    );
  }));

test('cleanup racing a forward and source deletion never removes a referenced copy blob', async () =>
  messagingFixture(async (fixture) => {
    const { actors, conversationId, request, app, messages, pool } = fixture,
      id = await readyText(fixture, 'race.txt');
    const source = await (
      await request(0, 'POST', `/conversations/${conversationId}/messages`, {
        clientMessageId: randomUUID(),
        text: '',
        attachmentIds: [id],
      })
    ).json();
    const target = await messages.getOrCreate(actors[0].id, actors[2].id),
      cleanup = app.get(AttachmentCleanup);
    const [forward] = await Promise.allSettled([
      app.get(MessagingForwardService).forward(actors[0].id, target.id, source.id, randomUUID()),
      messages.remove(actors[0].id, conversationId, source.id, 'everyone'),
      cleanup.processBatch(),
    ]);
    await cleanup.processBatch();
    await cleanup.processBatch();
    if (forward.status === 'fulfilled') {
      const history = await (
          await request(2, 'GET', `/conversations/${target.id}/messages`)
        ).json(),
        copy = history.items.find((message: { id: string }) => message.id === forward.value.id);
      const result = await fetch(
        `${await app.getUrl()}/api/v1/messaging/conversations/${target.id}/messages/${copy.id}/attachments/${copy.attachments[0].id}?viewer=${actors[2].id}`,
        { headers: { Cookie: actors[2].cookie } },
      );
      assert.equal(result.status, 200);
      assert.equal(await result.text(), 'race.txt');
    } else {
      assert.equal(forward.reason.getStatus(), 404);
      assert.equal(
        (await pool.query('SELECT count(*)::int AS n FROM message_uploads WHERE id=$1', [id]))
          .rows[0].n,
        0,
      );
    }
  }));
