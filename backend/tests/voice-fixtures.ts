// Synthetic WebM/Opus container for parser boundaries, not a browser-compatibility fixture.
export function voiceWebm(durationMs = 40, codec = 'A_OPUS', trackType = 2, options: { declaredDuration?: number; packet?: Buffer; noBlocks?: boolean; unknownSizes?: boolean; trackScale?: number } = {}): Buffer {
  const element = (tag: string, payload: Buffer): Buffer => {
    let width = 1;
    while (payload.length >= 2 ** (7 * width) - 1) width++;
    const size = Buffer.alloc(width);
    size.writeUIntBE(2 ** (7 * width) + payload.length, 0, width);
    return Buffer.concat([Buffer.from(tag, 'hex'), size, payload]);
  };
  const uint = (tag: string, value: number) => {
    const width = Math.max(1, Math.ceil(Math.log2(value + 1) / 8));
    const bytes = Buffer.alloc(width);
    bytes.writeUIntBE(value, 0, width);
    return element(tag, bytes);
  };
  const group = (tag: string, ...parts: Buffer[]) => element(tag, Buffer.concat(parts));
  const text = (tag: string, value: string) => element(tag, Buffer.from(value));
  const rate = Buffer.alloc(8);
  rate.writeDoubleBE(48000);
  const opusHead = Buffer.from('4f707573486561640101000080bb0000000000', 'hex');
  const header = group('1a45dfa3', uint('4286', 1), uint('42f7', 1), uint('42f2', 4),
    uint('42f3', 8), text('4282', 'webm'), uint('4287', 4), uint('4285', 2));
  const declared = Buffer.alloc(8); declared.writeDoubleBE(options.declaredDuration ?? 0);
  const info = group('1549a966', uint('2ad7b1', 1000000), text('4d80', 'test'), ...(options.declaredDuration === undefined ? [] : [element('4489', declared)]));
  const trackScale = Buffer.alloc(8); trackScale.writeDoubleBE(options.trackScale ?? 1);
  const track = group('1654ae6b', group('ae', uint('d7', 1), uint('73c5', 1),
    uint('83', trackType), text('86', codec), element('63a2', opusHead),
    ...(options.trackScale === undefined ? [] : [element('23314f', trackScale)]), uint('23e383', 20000000), group('e1', element('b5', rate), uint('9f', 1))));
  const cluster = (timestamp: number) => group('1f43b675', uint('e7', timestamp),
    element('a3', Buffer.concat([Buffer.from('81000080', 'hex'), options.packet ?? Buffer.from('f8fffe', 'hex')])));
  const body = Buffer.concat([info, track, ...(options.noBlocks ? [] : [cluster(0), cluster(durationMs - 20)])]);
  return Buffer.concat([header, options.unknownSizes ? Buffer.concat([Buffer.from('1853806701ffffffffffffff','hex'), body]) : element('18538067', body)]);
}
