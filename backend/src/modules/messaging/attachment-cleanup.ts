import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit, BeforeApplicationShutdown } from '@nestjs/common';
import type { Dir } from 'node:fs';
import { lstat, opendir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { AttachmentStorage } from './attachment-storage';
@Injectable()
export class AttachmentCleanup implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(AttachmentCleanup.name);
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<number>;
  private stopping = false;
  private cursor?: Dir;
  constructor(
    private readonly database: DatabaseService,
    private readonly storage: AttachmentStorage,
  ) {}
  async onModuleInit() {
    await this.storage.prepare();
    this.timer = setInterval(() => void this.processBatch(), 60_000);
    this.timer.unref();
    void this.processBatch();
  }
  async beforeApplicationShutdown() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.active;
    await this.cursor?.close();
    this.cursor = undefined;
  }
  async processBatch(): Promise<number> {
    if (this.stopping) return 0;
    if (this.active) return this.active;
    const work = this.clean().catch(() => {
      this.logger.error('Attachment cleanup failed; a later pass will retry');
      return 0;
    });
    this.active = work;
    try {
      return await work;
    } finally {
      this.active = undefined;
    }
  }
  private async clean() {
    const client = await this.database.pool.connect();
    let count = 0;
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ id: string }>(
        `SELECT u.id FROM message_uploads u WHERE (u.claimed_at IS NOT NULL OR u.expires_at<clock_timestamp()) AND NOT EXISTS(SELECT 1 FROM message_attachments a WHERE a.upload_id=u.id) AND NOT EXISTS(SELECT 1 FROM conversations c WHERE c.avatar_upload_id=u.id) ORDER BY u.expires_at,u.id LIMIT 20 FOR UPDATE OF u SKIP LOCKED`,
      );
      for (const row of rows) {
        await this.storage.remove(row.id);
        await client.query('DELETE FROM message_uploads WHERE id=$1', [row.id]);
        count++;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    this.cursor ??= await opendir(join(this.storage.directory, 'incoming'));
    for (let i = 0; i < 20; i++) {
      const entry = await this.cursor.read();
      if (!entry) {
        await this.cursor.close();
        this.cursor = undefined;
        break;
      }
      if (!entry.name.startsWith('upload-')) continue;
      const path = join(this.storage.directory, 'incoming', entry.name);
      try {
        const info = await lstat(path);
        if (info.isDirectory() && info.mtimeMs < Date.now() - 24 * 60 * 60 * 1000) {
          await rm(path, { recursive: true, force: true });
          count++;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    return count;
  }
}
