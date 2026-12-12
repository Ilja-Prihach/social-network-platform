import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { validateVoice } from '../src/modules/messaging/voice-validation';
import { voiceWebm } from './voice-fixtures';

test('voice parser reads audio timing without trusting an uploaded duration field', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'voice-validate-'));
  try {
    const path = join(dir, 'recording');
    await writeFile(path, voiceWebm(40));
    assert.deepEqual(await validateVoice(path, 'audio/webm'), {
      kind: 'voice', mimeType: 'audio/webm', durationMs: 40,
      fileSize: voiceWebm(40).length, width: null, height: null,
    });
    await writeFile(path, voiceWebm(300000));
    assert.equal((await validateVoice(path, 'audio/webm')).durationMs, 300000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('voice parser rejects over-limit, unknown-codec, video and corrupt containers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'voice-reject-'));
  try {
    const path = join(dir, 'recording');
    for (const bytes of [voiceWebm(300001), voiceWebm(40, 'A_UNKNOWN'),
      voiceWebm(40, 'V_VP9', 1), Buffer.from('not audio'), voiceWebm().subarray(0, 40)]) {
      await writeFile(path, bytes);
      await assert.rejects(validateVoice(path, 'audio/webm'));
    }
    await writeFile(path, voiceWebm());
    await assert.rejects(validateVoice(path, 'audio/mp4'));
    await writeFile(path, Buffer.alloc(20 * 1024 * 1024 + 1));
    await assert.rejects(validateVoice(path, 'audio/webm'), { status: 413 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('forged short duration cannot hide long, missing or broken WebM packets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'voice-forged-'));
  try {
    const path = join(dir, 'voice');
    const long = voiceWebm(300001, 'A_OPUS', 2, { declaredDuration: 1 });
    await writeFile(path, long);
    await assert.rejects(validateVoice(path, 'audio/webm'), { status: 400 });
    for (const options of [{declaredDuration:1,noBlocks:true}, {declaredDuration:1,packet:Buffer.alloc(0)}, {declaredDuration:1,packet:Buffer.from([255])}, {declaredDuration:1,trackScale:1000}, {trackScale:NaN}]) {
      await writeFile(path, voiceWebm(40, 'A_OPUS', 2, options));
      await assert.rejects(validateVoice(path, 'audio/webm'));
    }
    await writeFile(path, voiceWebm(40).subarray(0, -1));
    await assert.rejects(validateVoice(path, 'audio/webm'));
    await writeFile(path, voiceWebm(40, 'A_OPUS', 2, {declaredDuration:1,unknownSizes:true}));
    assert.equal((await validateVoice(path, 'audio/webm')).durationMs, 40);
  } finally { await rm(dir, {recursive:true,force:true}); }
});
