import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import type { ReadStream } from 'node:fs';
import { and, eq, gt, inArray, notExists, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { postImages, postImageUploads, profiles } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { PostImageStorage } from './post-image-storage';
import type { ImageRender } from './post-image-render';

type ImageRow = typeof postImageUploads.$inferSelect;

export interface UploadedPostImage {
  uploadId: string;
  url: string;
  width: number;
  height: number;
  fileSize: number;
  createdAt: string;
}

export interface IncomingPostImage {
  path: string;
}

@Injectable()
export class PostImagesService implements OnModuleInit {
  private readonly logger = new Logger(PostImagesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly storage: PostImageStorage,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.storage.prepareIncoming();
  }

  async upload(
    accountId: string,
    files: IncomingPostImage[] = [],
  ): Promise<{ images: UploadedPostImage[] }> {
    const saved: Awaited<ReturnType<PostImageStorage['save']>>[] = [];
    try {
      if (!files.length || files.length > 10)
        throw new PublicHttpError(400, 'INVALID_PHOTO_COUNT', 'Select between 1 and 10 photos');
      // Sequential within a batch; storage also bounds processing across concurrent requests.
      for (const file of files) saved.push(await this.storage.save(file.path));
      const rows = await this.database.db
        .insert(postImageUploads)
        .values(saved.map((image) => ({ ...image, accountId })))
        .returning();
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        images: saved.map(({ id }) => {
          const row = byId.get(id)!;
          return {
            uploadId: id,
            url: `/api/v1/posts/image/${id}`,
            width: row.width,
            height: row.height,
            fileSize: row.fileSize,
            createdAt: row.createdAt.toISOString(),
          };
        }),
      };
    } catch (error) {
      await this.cleanup(saved.map(({ id }) => this.storage.remove(id)));
      throw error;
    } finally {
      await this.cleanup(files.map(({ path }) => rm(path, { force: true })));
    }
  }

  async render(accountId: string, id: string, options: ImageRender): Promise<UploadedPostImage> {
    const [source] = await this.database.db
      .select()
      .from(postImageUploads)
      .where(this.owned(accountId, id));
    if (!source) throw this.notFound();
    const image = await this.storage.render(source.id, options);
    try {
      const [row] = await this.database.db
        .insert(postImageUploads)
        .values({ ...image, accountId })
        .returning();
      return {
        uploadId: row.id,
        url: `/api/v1/posts/image/${row.id}`,
        width: row.width,
        height: row.height,
        fileSize: row.fileSize,
        createdAt: row.createdAt.toISOString(),
      };
    } catch (error) {
      await this.cleanup([this.storage.remove(image.id)]);
      throw error;
    }
  }

  async read(accountId: string, id: string): Promise<{ image: ImageRow; stream: ReadStream }> {
    const [image] = await this.database.db
      .select()
      .from(postImageUploads)
      .where(this.owned(accountId, id));
    if (!image) throw this.notFound();
    try {
      const file = await this.storage.open(image.id);
      return { image, stream: file.createReadStream() };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw this.notFound();
      throw error;
    }
  }

  async draft(
    accountId: string,
    ids: string[],
    renew = false,
  ): Promise<{ images: Array<UploadedPostImage & { expiresAt: string }> }> {
    if (!ids.length) return { images: [] };
    const rows = await this.database.db.transaction(async (tx) => {
      const owner = and(
        eq(postImageUploads.accountId, accountId),
        inArray(postImageUploads.id, ids),
      );
      if (renew) {
        // Lock in a stable order, then check wall-clock expiry after acquiring those locks.
        await tx
          .select({ id: postImageUploads.id })
          .from(postImageUploads)
          .where(owner)
          .orderBy(postImageUploads.id)
          .for('update');
      }
      const available = and(
        owner,
        gt(postImageUploads.expiresAt, sql`clock_timestamp()`),
        this.unattached(),
      );
      return renew
        ? tx
            .update(postImageUploads)
            .set({ expiresAt: sql`clock_timestamp() + interval '30 days'` })
            .where(available)
            .returning()
        : tx.select().from(postImageUploads).where(available);
    });
    const found = new Map(rows.map((row) => [row.id, row]));
    const images: Array<UploadedPostImage & { expiresAt: string }> = [];
    for (const id of ids) {
      const row = found.get(id);
      if (!row?.expiresAt) continue;
      try {
        const file = await this.storage.open(row.id);
        await file.close();
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue;
        throw error;
      }
      images.push({
        uploadId: id,
        url: `/api/v1/posts/image/${id}`,
        width: row.width,
        height: row.height,
        fileSize: row.fileSize,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      });
    }
    return { images };
  }

  async remove(accountId: string, id: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const [image] = await tx
        .select()
        .from(postImageUploads)
        .where(this.owned(accountId, id))
        .for('update');
      if (!image) throw this.notFound();
      // Keep the row/key if unlink fails, so a later request/cleanup can retry.
      await this.storage.remove(image.id);
      await tx.delete(postImageUploads).where(eq(postImageUploads.id, image.id));
    });
  }

  private owned(accountId: string, id: string) {
    return and(
      eq(postImageUploads.id, id),
      eq(postImageUploads.accountId, accountId),
      gt(postImageUploads.expiresAt, sql`now()`),
      this.unattached(),
    );
  }

  private unattached() {
    return and(
      notExists(
        this.database.db
          .select({ id: postImages.uploadId })
          .from(postImages)
          .where(eq(postImages.uploadId, postImageUploads.id)),
      ),
      notExists(
        this.database.db
          .select({ id: profiles.avatarUploadId })
          .from(profiles)
          .where(eq(profiles.avatarUploadId, postImageUploads.id)),
      ),
    );
  }

  private notFound(): PublicHttpError {
    return new PublicHttpError(404, 'IMAGE_NOT_FOUND', 'Photo not found');
  }

  private async cleanup(operations: Promise<unknown>[]): Promise<void> {
    const results = await Promise.allSettled(operations);
    if (results.some((result) => result.status === 'rejected'))
      this.logger.error('A temporary photo file could not be removed');
  }
}
