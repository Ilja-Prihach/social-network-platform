import { stat } from 'node:fs/promises';
import { parseFile, TrackType } from 'music-metadata';
import { PublicHttpError } from '../../shared/public-http-error';

const invalidVoice = () =>
  new PublicHttpError(400, 'INVALID_ATTACHMENT', 'The voice recording cannot be read');

export async function validateVoice(input: string, mimeType: 'audio/webm' | 'audio/mp4') {
  const fileSize = (await stat(input)).size;
  if (fileSize > 20 * 1024 * 1024)
    throw new PublicHttpError(413, 'ATTACHMENT_TOO_LARGE', 'The recording exceeds its size limit');
  if (fileSize < 1) throw invalidVoice();
  try {
    const metadata = await parseFile(input, {
      duration: true,
      skipCovers: true,
      maxMemoryAllocation: 2 * 1024 * 1024,
      maxMetadataEntries: 4096,
    });
    const { format, quality } = metadata;
    const tracks = format.trackInfo;
    if (quality.warnings.length || tracks.length !== 1 || tracks[0].type !== TrackType.audio)
      throw invalidVoice();
    const track = tracks[0];
    const webm = mimeType === 'audio/webm';
    if (
      (webm && (format.container !== 'EBML/webm' || track.codecId !== 'A_OPUS')) ||
      (!webm && (format.container?.startsWith('EBML') || track.codecId !== 'mp4a' ||
        !format.codec?.includes('AAC')))
    ) throw invalidVoice();
    // Include every available presentation/track duration; never accept unknown timing.
    const timings = [track.duration, format.duration, format.containerDuration]
      .filter((value): value is number => value !== undefined);
    if (!timings.length || timings.some((value) => !Number.isFinite(value) || value <= 0))
      throw invalidVoice();
    const durationMs = Math.ceil(Math.max(...timings) * 1000);
    if (durationMs > 300000)
      throw new PublicHttpError(400, 'VOICE_TOO_LONG', 'Record up to five minutes');
    return { kind: 'voice' as const, mimeType, fileSize, width: null, height: null, durationMs };
  } catch (error) {
    if (error instanceof PublicHttpError) throw error;
    // Parser internals and filenames must not escape through public errors.
    throw invalidVoice();
  }
}
