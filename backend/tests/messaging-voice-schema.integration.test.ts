import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { messagingFixture } from './messaging-context.fixture';

test('voice schema preserves old uploads and requires bounded duration for ready voice', async () =>
  messagingFixture(async ({ pool, actors, conversationId }) => {
    const insert = async (values: {
      kind?: string | null;
      ready?: boolean;
      duration?: number | null;
      mime?: string;
      size?: number;
      width?: number | null;
    } = {}) => {
      const { rows: [row] } = await pool.query(
        `INSERT INTO message_uploads
          (id,owner_id,conversation_id,filename,expected_size,ready,kind,mime_type,
           file_size,width,duration_ms)
         VALUES($1,$2,$3,'recording.webm',10,$4,$5,$6,$7,$8,$9)
         RETURNING duration_ms`,
        [randomUUID(), actors[0].id, conversationId, values.ready ?? true,
          values.kind === undefined ? 'voice' : values.kind,
          values.mime ?? 'audio/webm', values.size ?? 10, values.width ?? null,
          values.duration ?? null],
      );
      return row.duration_ms;
    };

    assert.equal(await insert({ ready: false, kind: null }), null);
    assert.equal(await insert({ duration: 1 }), 1);
    assert.equal(await insert({ duration: 300000, mime: 'audio/mp4' }), 300000);
    assert.equal(await insert({ kind: 'file', mime: 'text/plain' }), null);
    assert.equal(await insert({ kind: 'image', mime: 'image/png' }), null);
    assert.equal(await insert({ kind: 'video', mime: 'video/webm' }), null);

    for (const values of [
      {},
      { duration: 0 },
      { duration: -1 },
      { duration: 300001 },
      { duration: 1000, kind: 'file' },
      { duration: 1000, kind: null, ready: false },
      { duration: 1000, mime: 'video/webm' },
      { duration: 1000, width: 100 },
      { duration: 1000, size: 20 * 1024 * 1024 + 1 },
    ]) {
      await assert.rejects(insert(values), (error: unknown) =>
        typeof error === 'object' && error !== null && 'code' in error &&
        error.code === '23514',
      );
    }
  }));
