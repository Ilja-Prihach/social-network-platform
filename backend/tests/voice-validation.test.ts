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
