import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VoiceRecording, compressWaveform } from '../src/features/messaging/model/voiceRecording.ts';

function fixture(getStream) {
  let stops = 0, now = 0;
  const track = {enabled:true,stop:()=>stops++};
  const recorder = { state: 'inactive', mimeType: 'audio/webm;codecs=opus',
    start() { this.state = 'recording'; }, pause() { this.state = 'paused'; }, resume() { this.state = 'recording'; }, requestData() {}, stop() { this.state = 'inactive'; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const updates = [];
  const session = new VoiceRecording((state) => updates.push(state), {
    supports: (type) => type.includes('webm'), getStream: getStream ?? (() => Promise.resolve(stream)),
    create: () => recorder, now: () => now,
  });
  return { session, recorder, stream, updates, track, setNow: (value) => {now=value;}, stops: () => stops };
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

test('paused time does not consume the recording limit and preview can resume', async () => {
  const f = fixture(); await f.session.start(); f.setNow(1000); f.session.pause();
  assert.equal(f.session.state.elapsed,1000); assert.equal(f.track.enabled,false);
  f.recorder.ondataavailable({data:new Blob(['first'])});
  assert.equal(f.session.state.phase,'paused'); assert.equal(f.session.state.file.size,5);
  f.setNow(60000); f.session.resume(); assert.equal(f.track.enabled,true);
  assert.equal(f.session.state.file,null); f.setNow(61000); f.session.pause();
  assert.equal(f.session.state.elapsed,2000); f.session.cancel();
});
test('waveform uses measured values and keeps silence flat', () => {
  const peaks = compressWaveform([0,1,0.25,0]);
  assert.equal(peaks.length,64); assert.equal(Math.max(...peaks),1000);
  assert.equal(peaks[0],0); assert.ok(peaks.some((value)=>value===500));
  assert.deepEqual(compressWaveform([]),Array(64).fill(0));
});
