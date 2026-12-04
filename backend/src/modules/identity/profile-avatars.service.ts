import { Injectable, Logger } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles, postImageUploads } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { PostImageStorage } from '../posts/post-image-storage';
import { PostImageCleanup } from '../posts/post-image-cleanup';
import { profileAvatar } from './profile-avatar';

export interface IncomingProfileAvatar {
  path: string;
  mimetype: string;
}

@Injectable()
export class ProfileAvatarsService {
  private readonly logger = new Logger(ProfileAvatarsService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly storage: PostImageStorage,
    private readonly cleanup: PostImageCleanup,
  ) {}

  async upload(
    accountId: string,
    file?: IncomingProfileAvatar,
  ): Promise<{ avatars: ReturnType<typeof profileAvatar>[] }> {
    if (!file) throw new PublicHttpError(400, 'INVALID_AVATAR', 'Select a JPEG or PNG avatar');
    let saved: Awaited<ReturnType<PostImageStorage['save']>> | undefined;
    try {
      if (!['image/jpeg', 'image/png'].includes(file.mimetype)) throw this.invalid();
      saved = await this.storage.save(file.path);
      if (saved.mimeType !== file.mimetype || saved.width !== saved.height || saved.width > 512)
        throw this.invalid();
      const image = saved;
      const row = await this.database.db.transaction(async (tx) => {
        // Profile lock serializes replacements/deletions; new file IDs are never client-supplied.
        const [profile] = await tx
          .select({ avatar: profiles.avatarUploadId })
          .from(profiles)
          .where(eq(profiles.accountId, accountId))
          .for('update');
        if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
        const [inserted] = await tx
          .insert(postImageUploads)
          .values({ ...image, accountId, expiresAt: null })
          .returning();
        await tx
          .update(profiles)
          .set({ avatarUploadId: image.id })
          .where(eq(profiles.accountId, accountId));
        if (profile.avatar)
          await tx
            .update(postImageUploads)
            .set({
              expiresAt: sql`greatest(clock_timestamp(), ${postImageUploads.createdAt} + interval '1 microsecond')`,
            })
            .where(eq(postImageUploads.id, profile.avatar));
        return inserted;
      });
      void this.cleanup.processBatch();
      return { avatars: [profileAvatar(row)] };
    } catch (error) {
      if (saved) await this.removeFile(accountId, saved.id);
      throw error;
    } finally {
      try {
        await rm(file.path, { force: true });
      } catch {
        this.logger.error('A temporary avatar input could not be removed');
      }
    }
  }

  async remove(accountId: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const [profile] = await tx
        .select({ avatar: profiles.avatarUploadId })
        .from(profiles)
        .where(eq(profiles.accountId, accountId))
        .for('update');
      if (!profile?.avatar) return;
      await tx
        .update(profiles)
        .set({ avatarUploadId: null })
        .where(eq(profiles.accountId, accountId));
      await tx
        .update(postImageUploads)
        .set({
          expiresAt: sql`greatest(clock_timestamp(), ${postImageUploads.createdAt} + interval '1 microsecond')`,
        })
        .where(eq(postImageUploads.id, profile.avatar));
    });
    void this.cleanup.processBatch();
  }

  async read(
    id: string,
  ): Promise<{ image: typeof postImageUploads.$inferSelect; stream: ReadStream }> {
    const [row] = await this.database.db
      .select({ image: postImageUploads })
      .from(profiles)
      .innerJoin(postImageUploads, eq(postImageUploads.id, profiles.avatarUploadId))
      .innerJoin(accounts, eq(accounts.id, profiles.accountId))
      .where(
        and(
          eq(profiles.avatarUploadId, id),
          isNull(accounts.blockedAt),
          isNotNull(accounts.emailVerifiedAt),
        ),
      );
    if (!row) throw this.notFound();
    try {
      const file = await this.storage.open(id);
      return { image: row.image, stream: file.createReadStream() };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw this.notFound();
      throw error;
    }
  }

  private async removeFile(accountId: string, id: string): Promise<void> {
    try {
      // A COMMIT error can mean its response was lost. Wait for the profile lock before unlinking.
      const active = await this.database.db.transaction(async (tx) => {
        const [profile] = await tx
          .select({ avatar: profiles.avatarUploadId })
          .from(profiles)
          .where(eq(profiles.accountId, accountId))
          .for('update');
        return profile?.avatar === id;
      });
      if (!active) await this.storage.remove(id);
    } catch {
      this.logger.error('An unused avatar file could not be removed; orphan cleanup will retry');
    }
  }

  private invalid(): PublicHttpError {
    return new PublicHttpError(
      400,
      'INVALID_AVATAR',
      'Use a cropped square JPEG or PNG up to 512 pixels',
    );
  }

  private notFound(): PublicHttpError {
    return new PublicHttpError(404, 'AVATAR_NOT_FOUND', 'Avatar not found');
  }
}
