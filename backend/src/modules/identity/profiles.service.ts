import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { accounts, profiles, postImageUploads, posts } from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { isUniqueConflict } from './accounts.repository';
import { profileAvatar } from './profile-avatar';
import { parseProfileId, type ProfileUpdate } from './profile.validation';
import { followCounts, isFollowingSql } from '../follows/follows.queries';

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
  userMetadata: { following: number; followers: number };
}

export interface ProfileView {
  id: number;
  userName: string;
  aboutMe: string;
  avatars: ReturnType<typeof profileAvatar>[];
  userMetadata: { publications: number; following: number; followers: number };
  isFollowing: boolean;
  isFollowedBy: boolean;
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
        ...followCounts(profiles.accountId),
      })
      .from(profiles)
      .leftJoin(postImageUploads, eq(postImageUploads.id, profiles.avatarUploadId))
      .where(eq(profiles.accountId, accountId));
    if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    const { avatar, following, followers, ...details } = profile;
    return {
      ...details,
      createdAt: details.createdAt.toISOString(),
      avatars: avatar ? [profileAvatar(avatar)] : [],
      userMetadata: { following, followers },
    };
  }

  async requireVisibleProfile(rawId: string): Promise<string> {
    const [profile] = await this.database.db
      .select({ accountId: profiles.accountId })
      .from(profiles)
      .innerJoin(accounts, eq(accounts.id, profiles.accountId))
      .where(this.visibleProfileCondition(rawId));
    if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    return profile.accountId;
  }

  async getVisibleProfile(rawId: string, viewerId: string): Promise<ProfileView> {
    const [profile] = await this.database.db
      .select({
        id: profiles.publicId,
        userName: profiles.userName,
        aboutMe: profiles.aboutMe,
        avatar: {
          id: postImageUploads.id,
          width: postImageUploads.width,
          height: postImageUploads.height,
          fileSize: postImageUploads.fileSize,
          createdAt: postImageUploads.createdAt,
        },
        publications: sql<number>`(select count(*)::integer from ${posts} where ${posts.accountId} = ${profiles.accountId})`,
        ...followCounts(profiles.accountId),
        isFollowing: isFollowingSql(viewerId, profiles.accountId),
        isFollowedBy: isFollowingSql(profiles.accountId, viewerId),
      })
      .from(profiles)
      .innerJoin(accounts, eq(accounts.id, profiles.accountId))
      .leftJoin(postImageUploads, eq(postImageUploads.id, profiles.avatarUploadId))
      .where(this.visibleProfileCondition(rawId));
    if (!profile) throw new PublicHttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    return {
      id: profile.id,
      userName: profile.userName,
      aboutMe: profile.aboutMe,
      avatars: profile.avatar ? [profileAvatar(profile.avatar)] : [],
      userMetadata: {
        publications: profile.publications,
        following: profile.following,
        followers: profile.followers,
      },
      isFollowing: profile.isFollowing,
      isFollowedBy: profile.isFollowedBy,
    };
  }

  private visibleProfileCondition(rawId: string) {
    const id = parseProfileId(rawId);
    return and(
      eq(profiles.publicId, id),
      isNotNull(accounts.emailVerifiedAt),
      isNull(accounts.blockedAt),
    );
  }
}
