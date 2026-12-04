import { open, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { PublicHttpError } from '../../shared/public-http-error';
import { renderPostImage } from './post-image-render';
import type { ImageRender } from './post-image-render';

export const MAX_POST_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_POST_IMAGE_PIXELS = 50_000_000;

export interface PostImageMetadata {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
}

export async function normalizePostImage(
  inputPath: string,
  outputPath: string,
  render?: ImageRender,
): Promise<PostImageMetadata> {
  const input = await stat(inputPath);
  if (!render && input.size > MAX_POST_IMAGE_BYTES)
    throw new PublicHttpError(413, 'IMAGE_TOO_LARGE', 'Each photo must be at most 20 MiB');

  // Reject other loaders before sharp parses the file; the signature alone is not validation.
  const file = await open(inputPath, 'r');
  const signature = Buffer.alloc(12);
  try {
    await file.read(signature, 0, signature.length, 0);
  } finally {
    await file.close();
  }
  const format = signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? 'png'
    : signature.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      ? 'jpeg'
      : signature.toString('ascii', 0, 4) === 'RIFF' &&
          signature.toString('ascii', 8, 12) === 'WEBP'
        ? 'webp'
        : undefined;
  if (!format)
    throw new PublicHttpError(400, 'INVALID_IMAGE', 'A valid JPEG, PNG or WebP photo is required');

  try {
    const image = sharp(inputPath, {
      failOn: 'warning',
      limitInputPixels: MAX_POST_IMAGE_PIXELS,
    });
    const metadata = await image.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) !== 1)
      throw new PublicHttpError(
        400,
        'INVALID_IMAGE',
        'A single JPEG, PNG or WebP photo is required',
      );
    const result = render
      ? await renderPostImage(
          image,
          { width: metadata.width!, height: metadata.height! },
          format,
          outputPath,
          render,
        )
      : await image.autoOrient().toFormat(format).timeout({ seconds: 10 }).toFile(outputPath);
    return {
      mimeType: `image/${format}`,
      fileSize: result.size,
      width: result.width,
      height: result.height,
    };
  } catch (error) {
    if (error instanceof PublicHttpError || (error instanceof Error && 'code' in error))
      throw error;
    throw new PublicHttpError(
      400,
      'INVALID_IMAGE',
      'The photo is damaged or exceeds processing limits',
    );
  }
}
