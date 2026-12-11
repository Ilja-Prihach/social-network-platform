import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceRecording } from '../src/features/messaging/model/voiceRecording.ts';

function fixture(getStream) {
  let stops = 0;
  const recorder = { state: 'inactive', mimeType: 'audio/webm;codecs=opus',
    start() { this.state = 'recording'; }, stop() { this.state = 'inactive'; } };
  const stream = { getTracks: () => [{ stop: () => stops++ }] };
  const updates = [];
  const session = new VoiceRecording((state) => updates.push(state), {
    supports: (type) => type.includes('webm'), getStream: getStream ?? (() => Promise.resolve(stream)),
    create: () => recorder, now: () => 0,
  });
  return { session, recorder, stream, updates, stops: () => stops };
}
test('permission arriving after cancellation closes tracks and cannot restart capture', async () => {
  let resolve;
  const f = fixture(() => new Promise((done) => { resolve = done; }));
  const pending = f.session.start();
  assert.equal(f.session.state.phase, 'requesting');
  f.session.cancel();
  resolve(f.stream);
  await pending;
  assert.equal(f.stops(), 1);
  assert.equal(f.session.state.phase, 'idle');
  assert.equal(f.recorder.state, 'inactive');
});
test('stop creates a preview only after the final data event; cancel releases the file', async () => {
  const f = fixture();
  await f.session.start();
  f.session.stop();
  assert.equal(f.session.state.phase, 'stopping');
  assert.equal(f.stops(), 1);
  f.recorder.ondataavailable({ data: new Blob(['recording']) });
  f.recorder.onstop();
  assert.equal(f.session.state.phase, 'preview');
  assert.equal(f.session.state.file.size, 9);
  assert.match(f.session.state.file.name, /\.weba$/);
  f.session.cancel();
  assert.equal(f.session.state.file, null);
  assert.equal(f.session.state.url, null);
});
test('permission denial and unavailable formats do not leave an active session', async () => {
  const f = fixture(() => Promise.reject(new Error('Permission denied')));
  await f.session.start();
  assert.equal(f.session.state.error, 'microphone');
  assert.equal(f.session.state.phase, 'idle');
  const unsupported = new VoiceRecording(() => {}, { supports: () => false });
  await unsupported.start();
  assert.equal(unsupported.state.error, 'unsupported');
});
