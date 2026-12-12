import { createWriteStream } from 'node:fs';
import { chmod, mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PublicHttpError } from '../../shared/public-http-error';
import { messagingId } from './messaging.validation';

export interface AttachmentMetadata {
  kind: 'image' | 'video' | 'file' | 'voice';
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  durationMs?: number | null;
}
export class AttachmentStorage {
  private active = 0;
  constructor(readonly directory: string) {}
  async prepare() {
    for (const name of ['incoming', 'blobs']) {
      const path = join(this.directory, name);
      await mkdir(path, { recursive: true, mode: 0o700 });
      await chmod(path, 0o700);
    }
  }
  path(id: string) {
    return join(this.directory, 'blobs', messagingId(id));
  }
  async open(id: string) {
    return open(this.path(id), 'r');
  }
  async remove(id: string) {
    await rm(this.path(id), { force: true });
  }
  async receive(
    id: string,
    source: Readable,
    expected: number,
    validate: (input: string, output: string) => Promise<AttachmentMetadata>,
  ): Promise<AttachmentMetadata> {
    messagingId(id);
    if (!Number.isSafeInteger(expected) || expected < 1 || expected > 100 * 1024 * 1024)
      throw new PublicHttpError(413, 'ATTACHMENT_TOO_LARGE', 'Check the attachment size');
    if (this.active >= 2)
      throw new PublicHttpError(
        503,
        'ATTACHMENT_UPLOAD_BUSY',
        'Attachment upload is busy. Try again',
      );
    this.active++;
    let staging: string | undefined;
    try {
      await this.prepare();
      staging = await mkdtemp(join(this.directory, 'incoming', 'upload-'));
      const input = join(staging, 'input'),
        output = join(staging, 'output');
      let bytes = 0;
      const limit = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          bytes += chunk.length;
          callback(
            bytes > expected
              ? new PublicHttpError(
                  413,
                  'ATTACHMENT_TOO_LARGE',
                  'The attachment exceeds its declared size',
                )
              : null,
            chunk,
          );
        },
      });
      await pipeline(source, limit, createWriteStream(input, { flags: 'wx', mode: 0o600 }));
      if (bytes !== expected)
        throw new PublicHttpError(
          400,
          'ATTACHMENT_INCOMPLETE',
          'The attachment upload is incomplete',
        );
      const metadata = await validate(input, output);
      await chmod(output, 0o600);
      await rename(output, this.path(id));
      return metadata;
    } finally {
      try {
        if (staging) await rm(staging, { recursive: true, force: true });
      } finally {
        this.active--;
      }
    }
  }
}

export function attachmentRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | undefined {
  if (header === undefined) return;
  const fail = () =>
    new PublicHttpError(416, 'INVALID_RANGE', 'The requested range is not available');
  if (header.length > 100 || !/^bytes=\d*-\d*$/.test(header) || size < 1) throw fail();
  const [left, right] = header.slice(6).split('-');
  if (!left && !right) throw fail();
  if (!left) {
    const suffix = Number(right);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) throw fail();
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(left),
    last = right ? Number(right) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(last) || start >= size || start > last)
    throw fail();
  return { start, end: Math.min(size - 1, last) };
}
