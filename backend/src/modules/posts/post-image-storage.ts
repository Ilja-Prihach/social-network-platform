import { randomUUID } from 'node:crypto';
import { chmod, mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { PublicHttpError } from '../../shared/public-http-error';
import { normalizePostImage } from './post-image-validation';
import type { PostImageMetadata } from './post-image-validation';
import type { ImageRender } from './post-image-render';

export const uploadIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export class PostImageStorage {
  private processing = 0;

  constructor(readonly directory: string) {}

  async prepareIncoming(): Promise<void> {
    const incoming = join(this.directory, 'incoming');
    await mkdir(incoming, { recursive: true, mode: 0o700 });
    await chmod(incoming, 0o700);
  }

  // The caller supplies only server-owned temporary paths, never a path from the request body.
  async save(inputPath: string, render?: ImageRender): Promise<PostImageMetadata & { id: string }> {
    if (this.processing >= 2)
      throw new PublicHttpError(
        503,
        'IMAGE_PROCESSING_BUSY',
        'Photo processing is busy. Try again',
      );
    this.processing++;
    let staging: string | undefined;
    try {
      await mkdir(join(this.directory, 'tmp'), { recursive: true, mode: 0o700 });
      await mkdir(join(this.directory, 'images'), { recursive: true, mode: 0o700 });
      staging = await mkdtemp(join(this.directory, 'tmp', 'processed-'));
      const outputPath = join(staging, 'image');
      const metadata = await normalizePostImage(inputPath, outputPath, render);
      const id = randomUUID();
      await chmod(outputPath, 0o600);
      await rename(outputPath, this.filePath(id));
      return { id, ...metadata };
    } finally {
      try {
        if (staging) await rm(staging, { recursive: true, force: true });
      } finally {
        this.processing--;
      }
    }
  }

  // HTTP ownership checks belong to the service; storage only accepts canonical server IDs.
  render(id: string, options: ImageRender): ReturnType<PostImageStorage['save']> {
    return this.save(this.filePath(id), options);
  }

  open(id: string): ReturnType<typeof open> {
    return open(this.filePath(id), 'r');
  }

  async remove(id: string): Promise<void> {
    await rm(this.filePath(id), { force: true });
  }

  private filePath(id: string): string {
    if (!uploadIdPattern.test(id))
      throw new PublicHttpError(400, 'INVALID_UPLOAD_ID', 'The upload ID is invalid');
    return join(this.directory, 'images', id);
  }
}
