import { open, stat, rename } from 'node:fs/promises';
import sharp from 'sharp';
import { PublicHttpError } from '../../shared/public-http-error';
import { normalizePostImage } from '../posts/post-image-validation';
import { messageFields, messagingId } from './messaging.validation';
import type { AttachmentMetadata } from './attachment-storage';
import { validateVoice } from './voice-validation';
export const MiB = 1024 * 1024;
const types: Record<string, { kind: AttachmentMetadata['kind']; mime: string; limit: number }> = {
  weba: { kind: 'voice', mime: 'audio/webm', limit: 20 },
  m4a: { kind: 'voice', mime: 'audio/mp4', limit: 20 },
  jpg: { kind: 'image', mime: 'image/jpeg', limit: 20 },
  jpeg: { kind: 'image', mime: 'image/jpeg', limit: 20 },
  png: { kind: 'image', mime: 'image/png', limit: 20 },
  webp: { kind: 'image', mime: 'image/webp', limit: 20 },
  gif: { kind: 'image', mime: 'image/gif', limit: 20 },
  mp4: { kind: 'video', mime: 'video/mp4', limit: 100 },
  webm: { kind: 'video', mime: 'video/webm', limit: 100 },
  mov: { kind: 'video', mime: 'video/quicktime', limit: 100 },
  pdf: { kind: 'file', mime: 'application/pdf', limit: 20 },
  txt: { kind: 'file', mime: 'text/plain', limit: 20 },
  csv: { kind: 'file', mime: 'text/csv', limit: 20 },
  docx: {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    limit: 20,
  },
  xlsx: {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    limit: 20,
  },
  pptx: {
    kind: 'file',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    limit: 20,
  },
  zip: { kind: 'file', mime: 'application/zip', limit: 20 },
  '7z': { kind: 'file', mime: 'application/x-7z-compressed', limit: 20 },
  rar: { kind: 'file', mime: 'application/vnd.rar', limit: 20 },
};
const invalid = () =>
  new PublicHttpError(400, 'INVALID_ATTACHMENT', 'The attachment format is not supported');
export function attachmentName(value: unknown): string {
  if (typeof value !== 'string') throw invalid();
  const name = value.normalize('NFC');
  if (
    !name ||
    name !== name.trim() ||
    Array.from(name).length > 200 ||
    /[\/\\\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    throw invalid();
  attachmentPolicy(name);
  return name;
}
export function attachmentPolicy(name: string) {
  const ext = name.split('.').at(-1)!.toLowerCase();
  const policy = Object.hasOwn(types, ext) ? types[ext] : undefined;
  if (!policy) throw invalid();
  return policy;
}
export function reserveAttachment(body: unknown) {
  const fields = messageFields(body, ['id', 'name', 'size'], ['waveform']),
    name = attachmentName(fields.name),
    policy = attachmentPolicy(name);
  if (!Number.isSafeInteger(fields.size) || (fields.size as number) < 1) throw invalid();
  if ((fields.size as number) > policy.limit * MiB)
    throw new PublicHttpError(413, 'ATTACHMENT_TOO_LARGE', 'The attachment exceeds its size limit');
  const waveform = fields.waveform ?? null;
  if (waveform !== null && (policy.kind !== 'voice' || !Array.isArray(waveform) ||
    waveform.length !== 64 || waveform.some((value) => !Number.isInteger(value) || value < 0 || value > 1000))) throw invalid();
  return { id: messagingId(fields.id), name, size: fields.size as number, waveform: waveform as number[] | null };
}
export async function validateAttachment(
  name: string,
  input: string,
  output: string,
): Promise<AttachmentMetadata> {
  const policy = attachmentPolicy(name),
    size = (await stat(input)).size;
  if (size < 1 || size > policy.limit * MiB)
    throw new PublicHttpError(413, 'ATTACHMENT_TOO_LARGE', 'The attachment exceeds its size limit');
  if (policy.kind === 'voice') {
    const metadata = await validateVoice(input, policy.mime as 'audio/webm' | 'audio/mp4');
    await rename(input, output);
    return metadata;
  }
  const file = await open(input, 'r');
  const header = Buffer.alloc(64);
  let count: number;
  try {
    count = (await file.read(header, 0, 64, 0)).bytesRead;
  } finally {
    await file.close();
  }
  const bytes = header.subarray(0, count);
  const prefix = (hex: string) => bytes.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  const ext = name.split('.').at(-1)!.toLowerCase();
  let valid = false;
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      valid = prefix('ffd8ff');
      break;
    case 'png':
      valid = prefix('89504e470d0a1a0a');
      break;
    case 'webp':
      valid = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
      break;
    case 'gif':
      valid = ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6));
      break;
    case 'mp4':
    case 'mov':
      valid =
        bytes.toString('ascii', 4, 8) === 'ftyp' ||
        (ext === 'mov' && ['moov', 'mdat', 'wide'].includes(bytes.toString('ascii', 4, 8)));
      break;
    case 'webm':
      valid = prefix('1a45dfa3');
      break;
    case 'pdf':
      valid = bytes.toString('ascii', 0, 5) === '%PDF-';
      break;
    case 'zip':
    case 'docx':
    case 'xlsx':
    case 'pptx':
      valid = prefix('504b0304') || prefix('504b0506') || prefix('504b0708');
      break;
    case '7z':
      valid = prefix('377abcaf271c');
      break;
    case 'rar':
      valid = prefix('526172211a0700') || prefix('526172211a070100');
      break;
    case 'txt':
    case 'csv':
      valid = !bytes.includes(0) && !prefix('4d5a') && !prefix('7f454c46');
      break;
  }
  if (!valid) throw invalid();
  if (policy.kind === 'image' && ext !== 'gif') {
    const metadata = await normalizePostImage(input, output);
    if (metadata.mimeType !== policy.mime) throw invalid();
    return { kind: 'image', ...metadata };
  }
  let width: number | null = null,
    height: number | null = null;
  if (ext === 'gif') {
    try {
      const meta = await sharp(input, { limitInputPixels: 50_000_000 }).metadata();
      if (
        meta.format !== 'gif' ||
        !meta.width ||
        !meta.height ||
        meta.width * meta.height > 50_000_000
      )
        throw invalid();
      width = meta.width;
      height = meta.height;
    } catch {
      throw invalid();
    }
  }
  // Opaque files, including archives and Office ZIP containers, are never unpacked or inspected.
  await rename(input, output);
  return { kind: policy.kind, mimeType: policy.mime, fileSize: size, width, height };
}
