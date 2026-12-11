import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { messagingFixture } from './messaging-context.fixture';
import { voiceWebm } from './voice-fixtures';

test('voice upload/send/retry/forward retains duration and private media access', async () =>
  messagingFixture(async ({ actors, conversationId, request, app, messages }) => {
    const bytes = voiceWebm(1000), id = randomUUID(), waveform = Array.from({length:64},(_,i)=>i*10);
    const base = `/conversations/${conversationId}`;
    assert.equal((await request(0, 'POST', base + '/uploads', {
      id, name: 'voice.weba', size: bytes.length, waveform,
    })).status, 200);
    assert.equal((await request(0, 'POST', base + '/uploads', {id,name:'voice.weba',size:bytes.length,waveform:[...waveform].reverse()})).status,409);
    const uploaded = await fetch(`${await app.getUrl()}/api/v1/messaging/uploads/${id}`, {
      method: 'PUT', headers: { Cookie: actors[0].cookie, Origin: 'http://localhost:3000',
        'X-CSRF-Protection': '1', 'X-Expected-Viewer': actors[0].id,
        'Content-Type': 'application/octet-stream' }, body: new Uint8Array(bytes),
    });
    assert.equal(uploaded.status, 200);
    assert.equal((await uploaded.json()).durationMs, 1000);
    const body = { clientMessageId: randomUUID(), text: '', attachmentIds: [id] };
    const sent = await request(0, 'POST', base + '/messages', body);
    assert.equal(sent.status, 200);
    const message = await sent.json();
    assert.equal(message.attachments[0].kind, 'voice');
    assert.equal(message.attachments[0].durationMs, 1000);
    assert.deepEqual(message.attachments[0].waveform, waveform);
    assert.equal((await (await request(0, 'POST', base + '/messages', body)).json()).id, message.id);
    const file = `${await app.getUrl()}/api/v1/messaging${base}/messages/${message.id}/attachments/${message.attachments[0].id}`;
    for (const method of ['GET', 'HEAD']) {
      const read = await fetch(file + `?viewer=${actors[1].id}`, {
        method, headers: { Cookie: actors[1].cookie, Range: 'bytes=0-9' },
      });
      assert.equal(read.status, 206);
      assert.equal(read.headers.get('content-type'), 'audio/webm');
      assert.equal((await read.arrayBuffer()).byteLength, method === 'HEAD' ? 0 : 10);
    }
    const denied = await fetch(file + `?viewer=${actors[2].id}`, {
      headers: { Cookie: actors[2].cookie },
    });
    assert.equal(denied.status, 404);
    await denied.arrayBuffer();
    const target = await messages.getOrCreate(actors[0].id, actors[2].id);
    const forwarded = await request(0, 'POST', `/conversations/${target.id}/forward`, {
      clientMessageId: randomUUID(), messageId: message.id,
    });
    assert.equal(forwarded.status, 200);
    const copy = await forwarded.json();
    assert.equal(copy.attachments[0].durationMs, 1000);
    assert.deepEqual(copy.attachments[0].waveform, waveform);
    await request(0, 'DELETE', base + `/messages/${message.id}`, { scope: 'everyone' });
    const readCopy = await fetch(`${await app.getUrl()}/api/v1/messaging/conversations/${target.id}/messages/${copy.id}/attachments/${copy.attachments[0].id}?viewer=${actors[2].id}`, {
      headers: { Cookie: actors[2].cookie },
    });
    assert.equal(readCopy.status, 200);
    await readCopy.arrayBuffer();
  }));
