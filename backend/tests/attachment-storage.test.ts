import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { AttachmentStorage, attachmentRange } from '../src/modules/messaging/attachment-storage';

test('private streaming upload rejects truncated/oversized bodies and clears staging', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'message-upload-')),
    storage = new AttachmentStorage(dir),
    id = randomUUID();
  const validate = async (input: string, output: string) => {
    await rename(input, output);
    return {
      kind: 'file' as const,
      mimeType: 'text/plain',
      fileSize: 3,
      width: null,
      height: null,
    };
  };
  try {
    await assert.rejects(
      storage.receive(id, Readable.from([Buffer.from('too large')]), 3, validate),
      { status: 413 },
    );
    await assert.rejects(storage.receive(id, Readable.from([Buffer.from('a')]), 3, validate), {
      status: 400,
    });
    assert.deepEqual(await readdir(join(dir, 'incoming')), []);
    await storage.receive(id, Readable.from([Buffer.from('abc')]), 3, validate);
    assert.equal((await readFile(storage.path(id))).toString(), 'abc');
    assert.throws(() => storage.path('../outside'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('single ranges support browser open/suffix reads and reject malformed or unsatisfiable ranges', () => {
  assert.equal(attachmentRange(undefined, 100), undefined);
  assert.deepEqual(attachmentRange('bytes=10-', 100), { start: 10, end: 99 });
  assert.deepEqual(attachmentRange('bytes=-20', 100), { start: 80, end: 99 });
  assert.deepEqual(attachmentRange('bytes=0-1000', 100), { start: 0, end: 99 });
  for (const value of [
    'bytes=-0',
    'bytes=100-',
    'bytes=8-2',
    'bytes=0-1,4-5',
    'bytes=-',
    'wat',
    'bytes=999999999999999999999-',
  ])
    assert.throws(() => attachmentRange(value, 100), { status: 416 });
});
