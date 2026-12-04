import { Injectable, Logger } from '@nestjs/common';
import type { BeforeApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { lstat, opendir, rm } from 'node:fs/promises';
import type { Dir } from 'node:fs';
import { join } from 'node:path';
import { and, eq, inArray, lte, notExists, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { postImages, postImageUploads, profiles } from '../../infrastructure/database/schema';
import { PostImageStorage, uploadIdPattern } from './post-image-storage';

@Injectable()
export class PostImageCleanup implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(PostImageCleanup.name);
  private readonly cursors = new Map<string, Dir>();
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<number>;
  private stopping = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly storage: PostImageStorage,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.processBatch(), 60_000);
    this.timer.unref();
    void this.processBatch();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    await this.active;
    await Promise.all([...this.cursors.values()].map((cursor) => cursor.close()));
    this.cursors.clear();
  }

  async processBatch(): Promise<number> {
    if (this.stopping) return 0;
    if (this.active) return this.active;
    const work = this.clean().catch(() => {
      this.logger.error('Photo cleanup failed; a later pass will retry');
      return 0;
    });
    this.active = work;
    try {
      return await work;
    } finally {
      this.active = undefined;
    }
  }

  private async clean(): Promise<number> {
    const count = await this.database.db.transaction(async (tx) => {
      const expired = await tx
        .select({ id: postImageUploads.id })
        .from(postImageUploads)
        .where(
          and(
            lte(postImageUploads.expiresAt, sql`now()`),
            notExists(
              tx
                .select({ id: postImages.uploadId })
                .from(postImages)
                .where(eq(postImages.uploadId, postImageUploads.id)),
            ),
            notExists(
              tx
                .select({ id: profiles.avatarUploadId })
                .from(profiles)
                .where(eq(profiles.avatarUploadId, postImageUploads.id)),
            ),
          ),
        )
        .orderBy(postImageUploads.expiresAt, postImageUploads.id)
        .limit(50)
        .for('update', { skipLocked: true });
      let removed = 0;
      for (const { id } of expired) {
        try {
          await this.storage.remove(id);
        } catch {
          this.logger.error('A photo could not be removed; its metadata is retained');
          continue;
        }
        await tx.delete(postImageUploads).where(eq(postImageUploads.id, id));
        removed++;
      }
      return removed;
    });
    await this.scan('incoming', 86400000);
    await this.scan('tmp', 86400000);
    await this.scan('images', 30 * 86400000);
    return count;
  }

  private async scan(area: 'incoming' | 'tmp' | 'images', age: number): Promise<void> {
    let cursor = this.cursors.get(area);
    if (!cursor) {
      try {
        cursor = await opendir(join(this.storage.directory, area));
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
        throw error;
      }
      this.cursors.set(area, cursor);
    }
    const candidates: string[] = [];
    for (let n = 0; n < 100; n++) {
      const entry = await cursor.read();
      if (!entry) {
        await cursor.close();
        this.cursors.delete(area);
        break;
      }
      const valid =
        area === 'tmp'
          ? entry.isDirectory() && /^processed-[A-Za-z0-9_-]+$/.test(entry.name)
          : entry.isFile() &&
            (area === 'images' ? uploadIdPattern : /^[0-9a-f]{32}$/).test(entry.name);
      if (!valid) continue;
      try {
        if (
          (await lstat(join(this.storage.directory, area, entry.name))).mtimeMs <
          Date.now() - age
        )
          candidates.push(entry.name);
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      }
    }
    const retained =
      area === 'images' && candidates.length
        ? new Set(
            (
              await this.database.db
                .select({ id: postImageUploads.id })
                .from(postImageUploads)
                .where(inArray(postImageUploads.id, candidates))
            ).map(({ id }) => id),
          )
        : new Set<string>();
    for (const name of candidates) {
      if (!retained.has(name))
        await rm(join(this.storage.directory, area, name), {
          force: true,
          recursive: area === 'tmp',
        });
    }
  }
}
