import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles, postImageUploads } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { isUniqueConflict } from './accounts.repository';
import { profileAvatar } from './profile-avatar';
import type { ProfileUpdate } from './profile.validation';

export interface OwnProfile {
  id: number;
  userName: string;
  firstName: string;
  lastName: string;
  country: string | null;
  city: string | null;
  region: string;
  dateOfBirth: string | null;
  aboutMe: string;
  avatars: ReturnType<typeof profileAvatar>[];
  createdAt: string;
}

@Injectable()
export class ProfilesService {
  constructor(private readonly database: DatabaseService) {}

  async updateOwnProfile(accountId: string, input: ProfileUpdate): Promise<void> {
    try {
      const [updated] = await this.database.db
        .update(profiles)
        .set(input)
        .where(eq(profiles.accountId, accountId))
        .returning({ id: profiles.publicId });
      if (!updated) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    } catch (error) {
      if (isUniqueConflict(error, 'profiles_username_unique'))
        throw new PublicHttpError(409, 'USERNAME_UNAVAILABLE', 'User name is unavailable', {
          userName: 'This user name is already taken',
        });
      throw error;
    }
  }

  async getOwnProfile(accountId: string): Promise<OwnProfile> {
    const [profile] = await this.database.db
      .select({
        id: profiles.publicId,
        userName: profiles.userName,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        country: profiles.country,
        city: profiles.city,
        region: profiles.region,
        dateOfBirth: profiles.dateOfBirth,
        aboutMe: profiles.aboutMe,
        createdAt: profiles.createdAt,
        avatar: postImageUploads,
      })
      .from(profiles)
      .leftJoin(postImageUploads, eq(postImageUploads.id, profiles.avatarUploadId))
      .where(eq(profiles.accountId, accountId));
    if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    const { avatar, ...details } = profile;
    return {
      ...details,
      createdAt: details.createdAt.toISOString(),
      avatars: avatar ? [profileAvatar(avatar)] : [],
    };
  }

  async requireVisibleProfile(rawId: string): Promise<void> {
    const id = /^[1-9][0-9]*$/.test(rawId) ? Number(rawId) : NaN;
    if (Number.isSafeInteger(id) && id <= 2147483647) {
      const [profile] = await this.database.db
        .select({ id: profiles.publicId })
        .from(profiles)
        .innerJoin(accounts, eq(accounts.id, profiles.accountId))
        .where(
          and(
            eq(profiles.publicId, id),
            isNotNull(accounts.emailVerifiedAt),
            isNull(accounts.blockedAt),
          ),
        );
      if (profile) return;
    }
    throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
  }
}
