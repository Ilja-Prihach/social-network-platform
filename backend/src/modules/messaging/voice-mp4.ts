// Reference: https://developer.apple.com/documentation/quicktime-file-format/using_sample_atoms
// Voice-only ISO BMFF sample timing and byte coverage. Movie-header duration is not trusted.
interface Box { type: string; start: number; data: number; end: number }
const invalid = (): never => { throw new Error('Invalid audio sample table'); };
export function mp4VoiceDuration(bytes: Buffer): number {
  let structures = 0;
  const u32 = (at: number, end = bytes.length) => {
    if (at < 0 || at + 4 > end) return invalid();
    return bytes.readUInt32BE(at);
  };
  const u64 = (at: number, end = bytes.length) => {
    if (at < 0 || at + 8 > end) return invalid();
    const value = bytes.readBigUInt64BE(at);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) return invalid();
    return Number(value);
  };
  const boxes = (start: number, end: number): Box[] => {
    const result: Box[] = [];
    for (let at = start; at < end;) {
      if (++structures > 100000 || at + 8 > end) return invalid();
      const short = u32(at, end), type = bytes.toString('ascii', at + 4, at + 8);
      const size = short === 1 ? u64(at + 8, end) : short || end - at;
      const header = short === 1 ? 16 : 8;
      if (size < header || at + size > end) return invalid();
      result.push({ type, start: at, data: at + header, end: at + size }); at += size;
    }
    return result;
  };
  const children = (box: Box) => boxes(box.data, box.end);
  const one = (list: Box[], type: string): Box => {
    const found = list.filter((box) => box.type === type);
    if (found.length !== 1) return invalid();
    return found[0];
  };
  const table = (box: Box, width: number, offset = 4) => {
    const count = u32(box.data + offset, box.end);
    if (count > 100000 || box.data + offset + 4 + count * width !== box.end) return invalid();
    return count;
  };
  const root = boxes(0, bytes.length), movie = one(root, 'moov');
  one(root, 'ftyp');
  const mediaRanges = root.filter((box) => box.type === 'mdat');
  const tracks = children(movie).filter((box) => box.type === 'trak');
  if (tracks.length !== 1 || !mediaRanges.length) return invalid();
  const track = children(tracks[0]), mdia = children(one(track, 'mdia'));
  const header = one(mdia, 'mdhd'), version = bytes[header.data];
  if (version !== 0 && version !== 1) return invalid();
  const scale = u32(header.data + (version === 1 ? 20 : 12), header.end);
  const tkhd = one(track, 'tkhd');
  if (bytes[tkhd.data] !== 0 && bytes[tkhd.data] !== 1) return invalid();
  const trackId = u32(tkhd.data + (bytes[tkhd.data] === 1 ? 20 : 12), tkhd.end);
  const handler = one(mdia, 'hdlr');
  if (!scale || !trackId || handler.data + 12 > handler.end || bytes.toString('ascii', handler.data + 8, handler.data + 12) !== 'soun') return invalid();
  const stbl = children(one(children(one(mdia, 'minf')), 'stbl'));
  const stsd = one(stbl, 'stsd');
  if (u32(stsd.data + 4, stsd.end) !== 1) return invalid();
  const description = one(boxes(stsd.data + 8, stsd.end), 'mp4a');
  if (description.data + 28 > description.end) return invalid();
  // Only ordinary version0 audio sample entries are accepted; a changed entry needs an explicit implementation.
  if (bytes.readUInt16BE(description.data + 8) !== 0) return invalid();
  const rate = u32(description.data + 24, description.end) / 65536;
  if (!rate || rate !== scale) return invalid();
  const esds = one(boxes(description.data + 28, description.end), 'esds');
  const descriptor = (start: number, end: number, tag: number) => {
    let at = start;
    if (at >= end || bytes[at++] !== tag) return invalid();
    let size = 0, byte = 0, length = 0;
    do {
      if (at >= end || ++length > 4) return invalid();
      byte = bytes[at++]; size = size * 128 + (byte & 127);
    } while (byte & 128);
    if (at + size > end) return invalid();
    return { start: at, end: at + size };
  };
  const es = descriptor(esds.data + 4, esds.end, 3);
  let configStart = es.start + 3;
  if (configStart > es.end) return invalid();
  const esFlags = bytes[es.start + 2];
  if (esFlags & 128) configStart += 2;
  if (esFlags & 64) { if (configStart >= es.end) return invalid(); configStart += 1 + bytes[configStart]; }
  if (esFlags & 32) configStart += 2;
  const config = descriptor(configStart, es.end, 4);
  if (config.start + 13 > config.end || bytes[config.start] !== 0x40) return invalid();
  const asc = descriptor(config.start + 13, config.end, 5);
  let bit = asc.start * 8;
  const bits = (count: number) => {
    let value = 0;
    while (count--) {
      if (bit >= asc.end * 8) return invalid();
      value = value * 2 + ((bytes[Math.floor(bit / 8)] >> (7 - bit % 8)) & 1); bit++;
    }
    return value;
  };
  if (bits(5) !== 2) return invalid(); // AAC-LC; do not silently accept other object types.
  const index = bits(4);
  const ascRate = index === 15 ? bits(24) : [96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350][index];
  const channels = bits(4), frameSamples = bits(1) ? 960 : 1024;
  if (ascRate !== rate || channels < 1 || channels > 2 || channels !== bytes.readUInt16BE(description.data + 16) || bits(1) || bits(1)) return invalid();
  const ranges: { start: number; end: number }[] = [];
  let sampleCount = 0, total = 0, maximumEnd = 0;
  const sample = (start: number, size: number, ticks: number) => {
    if (++sampleCount > 100000 || !Number.isSafeInteger(start) || !size || !ticks || ticks > 2048 ||
      !mediaRanges.some((box) => start >= box.data && start + size <= box.end)) return invalid();
    ranges.push({ start, end: start + size });
    total += Math.max(ticks, frameSamples);
  };
  const sizesBox = one(stbl, 'stsz'), fixedSize = u32(sizesBox.data + 4, sizesBox.end);
  const count = u32(sizesBox.data + 8, sizesBox.end);
  if (count > 100000 || sizesBox.data + 12 + (fixedSize ? 0 : count * 4) !== sizesBox.end) return invalid();
  const stts = one(stbl, 'stts'), timeEntries = table(stts, 8);
  const durations: number[] = [];
  for (let i = 0; i < timeEntries; i++) {
    const at = stts.data + 8 + i * 8, n = u32(at, stts.end), duration = u32(at + 4, stts.end);
    if (!n || !duration || duration > 2048 || durations.length + n > 100000) return invalid();
    for (let j = 0; j < n; j++) durations.push(duration);
  }
  if (durations.length !== count) return invalid();
  if (count) {
    const chunkBox = stbl.find((box) => box.type === 'stco' || box.type === 'co64');
    if (!chunkBox) return invalid();
    const width = chunkBox.type === 'co64' ? 8 : 4, chunks = table(chunkBox, width);
    const stsc = one(stbl, 'stsc'), mappings = table(stsc, 12);
    if (!mappings || !chunks) return invalid();
    const entries = Array.from({ length: mappings }, (_, i) => {
      const at = stsc.data + 8 + i * 12;
      return { first: u32(at, stsc.end), count: u32(at + 4, stsc.end), description: u32(at + 8, stsc.end) };
    });
    if (entries[0].first !== 1 || entries.some((entry, i) => !entry.count || entry.description !== 1 || entry.first > chunks || (i > 0 && entry.first <= entries[i - 1].first))) return invalid();
    let index = 0, mapping = 0;
    for (let chunk = 1; chunk <= chunks; chunk++) {
      if (entries[mapping + 1]?.first === chunk) mapping++;
      const at = chunkBox.data + 8 + (chunk - 1) * width;
      let offset = width === 8 ? u64(at, chunkBox.end) : u32(at, chunkBox.end);
      for (let j = 0; j < entries[mapping].count; j++) {
        if (index >= count) return invalid();
        const size = fixedSize || u32(sizesBox.data + 12 + index * 4, sizesBox.end);
        sample(offset, size, durations[index]); offset += size; index++;
      }
    }
    if (index !== count) return invalid();
    maximumEnd = total;
  }
  const mvex = children(movie).find((box) => box.type === 'mvex');
  let defaultDuration = 0, defaultSize = 0;
  if (mvex) {
    const trex = one(children(mvex), 'trex');
    if (u32(trex.data + 4, trex.end) !== trackId || u32(trex.data + 8, trex.end) !== 1) return invalid();
    defaultDuration = u32(trex.data + 12, trex.end); defaultSize = u32(trex.data + 16, trex.end);
  }
  for (const moof of root.filter((box) => box.type === 'moof')) {
    const traf = children(one(children(moof), 'traf')), tfhd = one(traf, 'tfhd');
    const flags = u32(tfhd.data, tfhd.end) & 0xffffff;
    if (u32(tfhd.data + 4, tfhd.end) !== trackId || (flags & 0x010000)) return invalid();
    let at = tfhd.data + 8;
    const base = flags & 1 ? u64(at, tfhd.end) : moof.start;
    if (flags & 1) at += 8;
    if (flags & 2) { if (u32(at, tfhd.end) !== 1) return invalid(); at += 4; }
    const duration = flags & 8 ? u32(at, tfhd.end) : defaultDuration;
    if (flags & 8) at += 4;
    const size = flags & 16 ? u32(at, tfhd.end) : defaultSize;
    if (flags & 16) at += 4;
    if (flags & 32) at += 4;
    if (at !== tfhd.end) return invalid();
    const tfdt = one(traf, 'tfdt');
    if (bytes[tfdt.data] !== 0 && bytes[tfdt.data] !== 1) return invalid();
    let time = bytes[tfdt.data] === 1 ? u64(tfdt.data + 4, tfdt.end) : u32(tfdt.data + 4, tfdt.end);
    let offset: number | undefined;
    const runs = traf.filter((box) => box.type === 'trun');
    if (!runs.length) return invalid();
    for (const run of runs) {
      const runFlags = u32(run.data, run.end) & 0xffffff, n = u32(run.data + 4, run.end);
      if (!n || sampleCount + n > 100000) return invalid();
      at = run.data + 8;
      if (runFlags & 1) { u32(at, run.end); offset = base + bytes.readInt32BE(at); at += 4; }
      if (runFlags & 4) at += 4;
      if (offset === undefined) return invalid();
      for (let i = 0; i < n; i++) {
        const ticks = runFlags & 0x100 ? u32(at, run.end) : duration;
        if (runFlags & 0x100) at += 4;
        const sampleSize = runFlags & 0x200 ? u32(at, run.end) : size;
        if (runFlags & 0x200) at += 4;
        if (runFlags & 0x400) at += 4;
        // Audio composition offsets must be zero; no edits hide samples from the duration bound.
        if (runFlags & 0x800) { if (u32(at, run.end)) return invalid(); at += 4; }
        sample(offset, sampleSize, ticks); offset += sampleSize; time += ticks;
      }
      if (at !== run.end) return invalid();
    }
    maximumEnd = Math.max(maximumEnd, time);
  }
  if (!sampleCount) return invalid();
  ranges.sort((a, b) => a.start - b.start);
  if (ranges.some((range, i) => i > 0 && range.start < ranges[i - 1].end)) return invalid();
  return Math.ceil(Math.max(total, maximumEnd) * 1000 / scale);
}
