import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mp4VoiceDuration } from '../src/modules/messaging/voice-mp4';

// Small, structurally complete sample-table fixtures; not playback/decoder evidence.
function audioMp4({ samples = 2, ticks = 1024, forgedHeader = 1, truncated = false, fragmented = false, asc = 0x1188, rate = 48000 } = {}) {
  const u32 = (...values: number[]) => { const out = Buffer.alloc(values.length * 4); values.forEach((v, i) => out.writeUInt32BE(v, i * 4)); return out; };
  const box = (type: string, ...data: Buffer[]): Buffer => {
    const body = Buffer.concat(data); return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]);
  };
  const descriptor = (type: number, body: Buffer) => Buffer.concat([Buffer.from([type,body.length]),body]);
  const config = Buffer.alloc(2); config.writeUInt16BE(asc);
  const esds = box('esds', u32(0), descriptor(3, Buffer.concat([Buffer.from([0,1,0]),
    descriptor(4, Buffer.concat([Buffer.from([0x40,0x15,0,0,0]),u32(0,0),descriptor(5,config)]))])));
  const entry = Buffer.alloc(28); entry.writeUInt16BE(1,6); entry.writeUInt16BE(1,16); entry.writeUInt16BE(16,18); entry.writeUInt32BE(rate * 65536,24);
  const sampleDescription = box('stsd',u32(0,1),box('mp4a',entry,esds));
  const header = box('ftyp',Buffer.from('M4A '),u32(0),Buffer.from('isom'));
  const buildMovie = (offset: number) => {
    const stbl = box('stbl',sampleDescription,
      box('stts', fragmented ? u32(0,0) : u32(0,1,samples,ticks)),
      box('stsz',u32(0,fragmented ? 0 : 3,fragmented ? 0 : samples)),
      box('stsc',fragmented ? u32(0,0) : u32(0,1,1,samples,1)),
      box('stco',fragmented ? u32(0,0) : u32(0,1,offset)));
    const mdia = box('mdia',box('mdhd',u32(0,0,0,rate,forgedHeader)),
      box('hdlr',u32(0,0),Buffer.from('soun')),box('minf',stbl));
    const track = box('trak',box('tkhd',u32(0,0,0,1)),mdia);
    return box('moov',track,...(fragmented ? [box('mvex',box('trex',u32(0,1,1,ticks,3,0)))] : []));
  };
  const movie = buildMovie(header.length + buildMovie(0).length + 8);
  const payload = box('mdat',Buffer.alloc(samples * 3,0x21));
  if (!fragmented) {
    const bytes = Buffer.concat([header,movie,payload]);
    return truncated ? bytes.subarray(0,-1) : bytes;
  }
  const buildFragment = (offset: number) => box('moof',box('mfhd',u32(0,1)),box('traf',
    box('tfhd',u32(0x020000,1)),box('tfdt',u32(0,0)),box('trun',u32(1,samples,offset))));
  const fragment = buildFragment(buildFragment(0).length + 8);
  const bytes = Buffer.concat([header,movie,fragment,payload]);
  return truncated ? bytes.subarray(0,-1) : bytes;
}
test('MP4 timing uses sample tables and complete media bytes, not mdhd duration', () => {
  assert.equal(mp4VoiceDuration(audioMp4()), 43);
  assert.equal(mp4VoiceDuration(audioMp4({fragmented:true})),43);
  assert.equal(mp4VoiceDuration(audioMp4({ticks:1})),43);
  assert.throws(() => mp4VoiceDuration(audioMp4({truncated:true})));
  assert.throws(() => mp4VoiceDuration(audioMp4({fragmented:true,truncated:true})));
  assert.throws(() => mp4VoiceDuration(audioMp4({asc:0x1208}))); // config says44.1k, header says48k
  assert.throws(() => mp4VoiceDuration(audioMp4({samples:0})));
  assert.ok(mp4VoiceDuration(audioMp4({samples:14063,ticks:1,forgedHeader:1})) > 300000);
});
