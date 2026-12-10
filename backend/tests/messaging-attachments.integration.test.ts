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
        body: bytes,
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
      body: archive,
    });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).mimeType, 'application/zip');
  }));

test('native private media authenticates every GET/HEAD/range and archives remain download-only',async()=>messagingFixture(async({actors,conversationId,request,app})=>{
 const id=randomUUID(),bytes=Buffer.from('private attachment bytes');
 await request(0,'POST',`/conversations/${conversationId}/uploads`,{id,name:'note.txt',size:bytes.length});
 const host=await app.getUrl();
 assert.equal((await fetch(`${host}/api/v1/messaging/uploads/${id}`,{method:'PUT',headers:{Cookie:actors[0].cookie,Origin:'http://localhost:3000','X-CSRF-Protection':'1','X-Expected-Viewer':actors[0].id,'Content-Type':'application/octet-stream'},body:new Uint8Array(bytes)})).status,200);
 const url=`${host}/api/v1/messaging/uploads/${id}/file?viewer=${actors[0].id}`;
 const get=(cookie:string,method='GET',range?:string)=>fetch(url,{method,headers:{Cookie:cookie,...(range?{Range:range}:{})}});
 assert.equal((await get(actors[1].cookie)).status,409);
 assert.equal((await fetch(url)).status,401);
 const part=await get(actors[0].cookie,'GET','bytes=0-6');assert.equal(part.status,206);assert.equal(await part.text(),'private');assert.match(part.headers.get('content-disposition')! ,/^attachment;/);assert.match(part.headers.get('cache-control')!,/no-store/);
 const head=await get(actors[0].cookie,'HEAD');assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(bytes.length));assert.equal(await head.text(),'');
 assert.equal((await get(actors[0].cookie,'GET','bytes=10000-')).status,416);
 assert.equal((await fetch(url.replace(actors[0].id,actors[1].id),{headers:{Cookie:actors[1].cookie}})).status,404);
}));
