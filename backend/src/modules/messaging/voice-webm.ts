// References: https://www.rfc-editor.org/rfc/rfc6716 https://www.rfc-editor.org/rfc/rfc9559
// Bounded voice-only framing validation. RFC6716 §3 and RFC9559 §10.
// This validates packet framing/timing, not the sound produced by a decoder.
const invalid = (): never => { throw new Error('Invalid voice framing'); };
export function opusDuration(packet: Buffer): number {
  if (!packet.length) return invalid();
  const config = packet[0] >> 3, code = packet[0] & 3;
  const frameMs = config >= 16 ? 2.5 * 2 ** (config & 3)
    : config >= 12 ? 10 * 2 ** (config & 1) : [10, 20, 40, 60][config & 3];
  let at = 1, end = packet.length, frames = code === 0 ? 1 : 2;
  const length = () => {
    if (at >= end) return invalid();
    const first = packet[at++];
    if (first < 252) return first;
    if (at >= end) return invalid();
    return first + 4 * packet[at++];
  };
  const validFrame = (size: number) => {
    if (size < 1 || size > 1275) invalid();
  };
  if (code === 0) validFrame(end - at);
  else if (code === 1) {
    if ((end - at) % 2) return invalid();
    validFrame((end - at) / 2);
  } else if (code === 2) {
    const first = length();
    validFrame(first); validFrame(end - at - first);
  } else {
    if (at >= end) return invalid();
    const control = packet[at++];
    frames = control & 63;
    if (!frames || frames * frameMs > 120) return invalid();
    if (control & 64) {
      let padding = 0, byte: number;
      do { if (at >= end) return invalid(); byte = packet[at++]; padding += byte === 255 ? 254 : byte; } while (byte === 255);
      end -= padding;
      if (end < at) return invalid();
    }
    if (control & 128) {
      let used = 0;
      for (let i = 1; i < frames; i++) { const size = length(); validFrame(size); used += size; }
      validFrame(end - at - used);
    } else {
      if ((end - at) % frames) return invalid();
      validFrame((end - at) / frames);
    }
  }
  return frames * frameMs;
}

export function webmVoiceDuration(bytes: Buffer): number {
  let elements = 0, scale = 1_000_000, trackId = 0, tracks = 0, blocks = 0;
  let codecDelay = 0, maximumEnd = 0, packetTime = 0;
  const vint = (at: number, end: number, id = false) => {
    if (at >= end || !bytes[at]) return invalid();
    let width = 1;
    while (!(bytes[at] & (1 << (8 - width)))) width++;
    if (width > (id ? 4 : 8) || at + width > end) return invalid();
    let value = BigInt(id ? bytes[at] : bytes[at] & ((1 << (8 - width)) - 1));
    for (let i = 1; i < width; i++) value = value * 256n + BigInt(bytes[at + i]);
    const unknown = !id && value === (1n << BigInt(7 * width)) - 1n;
    if (!unknown && value > BigInt(Number.MAX_SAFE_INTEGER)) return invalid();
    return { value: Number(value), next: at + width, width, unknown };
  };
  const uint = (start: number, end: number) => {
    if (end <= start || end - start > 8) return invalid();
    let value = 0;
    for (let at = start; at < end; at++) value = value * 256 + bytes[at];
    if (!Number.isSafeInteger(value)) return invalid();
    return value;
  };
  const walk = (start: number, end: number, visit: (id: number, start: number, end: number) => void) => {
    for (let at = start; at < end;) {
      if (++elements > 200000) return invalid();
      const id = vint(at, end, true), size = vint(id.next, end);
      // Unknown sizes are permitted for the outer Segment and streaming Clusters only.
      if (size.unknown && id.value !== 0x18538067 && id.value !== 0x1f43b675) return invalid();
      let finish = size.unknown ? end : size.next + size.value;
      if (finish > end || finish < size.next) return invalid();
      if (size.unknown && id.value === 0x1f43b675) {
        // A same-level Cluster terminates a streaming Cluster. Inspect element headers, not frame bytes.
        let next = size.next;
        while (next < end) {
          const child = vint(next, end, true);
          if (child.value === 0x1f43b675 || child.value === 0x1c53bb6b || child.value === 0x1254c367) { finish = next; break; }
          const childSize = vint(child.next, end);
          if (childSize.unknown) return invalid();
          next = childSize.next + childSize.value;
          if (next > end) return invalid();
        }
      }
      visit(id.value, size.next, finish);
      at = finish;
    }
  };
  const block = (start: number, end: number, clusterTime: number) => {
    const track = vint(start, end);
    if (track.unknown || track.value !== trackId || track.next + 3 >= end) return invalid();
    const timestamp = bytes.readInt16BE(track.next);
    const lace = (bytes[track.next + 2] >> 1) & 3;
    let at = track.next + 3, count = 1;
    const sizes: number[] = [];
    if (lace) {
      count = bytes[at++] + 1;
      if (count < 2) return invalid();
      if (lace === 1) {
        for (let i = 1; i < count; i++) {
          let size = 0, byte: number;
          do { if (at >= end) return invalid(); byte = bytes[at++]; size += byte; } while (byte === 255);
          sizes.push(size);
        }
      } else if (lace === 3) {
        const first = vint(at, end); at = first.next;
        if (first.unknown) return invalid();
        sizes.push(first.value);
        for (let i = 2; i < count; i++) {
          const delta = vint(at, end); at = delta.next;
          if (delta.unknown) return invalid();
          sizes.push(sizes.at(-1)! + delta.value - (2 ** (7 * delta.width - 1) - 1));
        }
      }
      if (lace === 2) {
        if ((end - at) % count) return invalid();
        sizes.push(...Array<number>(count - 1).fill((end - at) / count));
      }
    }
    sizes.push(end - at - sizes.reduce((sum, size) => sum + size, 0));
    let duration = 0;
    for (const size of sizes) {
      if (!Number.isSafeInteger(size) || size <= 0 || at + size > end) return invalid();
      duration += opusDuration(bytes.subarray(at, at + size)); at += size;
    }
    const position = (clusterTime + timestamp) * scale / 1e6;
    if (position < -1000 || !Number.isFinite(position)) return invalid();
    maximumEnd = Math.max(maximumEnd, position + duration);
    packetTime += duration;
    blocks++;
  };
  let segments = 0, infos = 0;
  walk(0, bytes.length, (id, start, end) => {
    if (id !== 0x18538067) return;
    if (++segments !== 1) return invalid();
    // Read track identity and timestamp scale before inspecting any audio blocks.
    walk(start, end, (child, a, b) => {
      if (child === 0x1549a966) {
        if (++infos !== 1) return invalid();
        let seenScale = false;
        walk(a, b, (key, x, y) => { if (key === 0x2ad7b1) { if (seenScale) return invalid(); seenScale = true; scale = uint(x, y); } });
      }
      if (child === 0x1654ae6b) walk(a, b, (key, x, y) => {
        if (key !== 0xae) return;
        let type = 0, codec = '', number = 0;
        tracks++;
        const seen = new Set<number>();
        walk(x, y, (field, p, q) => {
          if ([0xd7,0x83,0x86,0x56aa,0x23314f,0x537f].includes(field)) { if (seen.has(field)) return invalid(); seen.add(field); }
          if (field === 0x23314f) {
            const value = q - p === 4 ? bytes.readFloatBE(p) : q - p === 8 ? bytes.readDoubleBE(p) : NaN;
            if (value !== 1) return invalid();
          }
          if (field === 0x537f && bytes.subarray(p,q).some((byte) => byte !== 0)) return invalid();
          if (field === 0xd7) number = uint(p, q);
          if (field === 0x83) type = uint(p, q);
          if (field === 0x86) codec = bytes.toString('ascii', p, q);
          if (field === 0x56aa) codecDelay = uint(p, q) / 1e6;
        });
        if (type !== 2 || codec !== 'A_OPUS' || !number) return invalid();
        trackId = number;
      });
    });
    if (tracks !== 1 || !scale || codecDelay < 0 || codecDelay > 1000) return invalid();
    walk(start, end, (child, a, b) => {
      if (child !== 0x1f43b675) return;
      let time: number | undefined;
      walk(a, b, (key, x, y) => { if (key === 0xe7) { if (time !== undefined) return invalid(); time = uint(x, y); } });
      if (time === undefined) return invalid();
      walk(a, b, (key, x, y) => {
        if (key === 0xa3) block(x, y, time!);
        if (key === 0xa0) walk(x, y, (field, p, q) => { if (field === 0xa1) block(p, q, time!); });
      });
    });
  });
  if (!segments || !blocks) return invalid();
  // Both presentation span and total packet duration are bounded, even with overlapping timestamps.
  return Math.ceil(Math.max(maximumEnd, packetTime));
}
