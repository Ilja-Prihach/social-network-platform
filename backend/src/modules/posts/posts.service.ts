import { Injectable } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  accounts,
  postImages,
  postImageUploads,
  posts,
  profiles,
  userSavedPosts,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { ProfilesService } from '../identity/profiles.service';
import { PostImageCleanup } from './post-image-cleanup';
import { PostImageStorage } from './post-image-storage';
import type { UploadedPostImage } from './post-images.service';
import { PostLikesService } from './post-likes.service';
import { isFollowingSql } from '../follows/follows.queries';
import { commentCount } from './post-comments.queries';
import type { NewPost, PostPage } from './post.validation';

type PostRow = Pick<
  typeof posts.$inferSelect,
  'id' | 'description' | 'location' | 'createdAt' | 'updatedAt'
> & {
  ownerId: number;
  userName: string;
  avatarUploadId: string | null;
  isFollowing: boolean;
  commentsCount: number;
  isSaved: boolean;
};

export interface PublicPost extends Omit<PostRow, 'createdAt' | 'updatedAt' | 'avatarUploadId'> {
  createdAt: string;
  updatedAt: string;
  images: UploadedPostImage[];
  avatarOwner: string | null;
  likesCount: number;
  isLiked: boolean;
  likesAvatars: string[];
  likesUserName: string | null;
}

type PostsPage = {
  items: PublicPost[];
  totalCount: number;
  pageSize: number;
  nextCursor: number | null;
};

@Injectable()
export class PostsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly storage: PostImageStorage,
    private readonly profilesService: ProfilesService,
    private readonly cleanup: PostImageCleanup,
    private readonly likes: PostLikesService,
  ) {}

  async create(accountId: string, input: NewPost): Promise<PublicPost> {
    const id = await this.database.db.transaction(async (tx) => {
      const owner = and(
        eq(postImageUploads.accountId, accountId),
        inArray(postImageUploads.id, input.uploadIds),
      );
      await tx
        .select({ id: postImageUploads.id })
        .from(postImageUploads)
        .where(owner)
        .orderBy(postImageUploads.id)
        .for('update');
      const available = await tx
        .select()
        .from(postImageUploads)
        .where(
          and(
            owner,
            gt(postImageUploads.expiresAt, sql`clock_timestamp()`),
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
        );
      if (available.length !== input.uploadIds.length) {
        // The same ordered uploads are a natural retry key after an uncertain network response.
        const previous = await tx
          .select({
            id: posts.id,
            description: posts.description,
            location: posts.location,
            uploadId: postImages.uploadId,
          })
          .from(posts)
          .innerJoin(postImages, eq(postImages.postId, posts.id))
          .where(
            and(
              eq(posts.accountId, accountId),
              eq(
                posts.id,
                sql`(SELECT ${postImages.postId} FROM ${postImages} WHERE ${postImages.uploadId} = ${input.uploadIds[0]})`,
              ),
            ),
          )
          .orderBy(postImages.position);
        if (
          previous.length === input.uploadIds.length &&
          previous.every(
            (row, index) =>
              row.uploadId === input.uploadIds[index] &&
              row.description === input.description &&
              row.location === input.location,
          )
        )
          return previous[0].id;
        throw new PublicHttpError(
          400,
          'IMAGE_UNAVAILABLE',
          'Select your available draft photos again',
        );
      }
      // Row locks prevent the draft delete/cleanup paths from removing files before attachment.
      for (const image of available) {
        try {
          const file = await this.storage.open(image.id);
          await file.close();
        } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
            throw new PublicHttpError(
              400,
              'IMAGE_UNAVAILABLE',
              'Select your available draft photos again',
            );
          throw error;
        }
      }
      const [post] = await tx
        .insert(posts)
        .values({ accountId, description: input.description, location: input.location })
        .returning({ id: posts.id });
      await tx
        .insert(postImages)
        .values(
          input.uploadIds.map((uploadId, position) => ({ uploadId, position, postId: post.id })),
        );
      await tx.update(postImageUploads).set({ expiresAt: null }).where(owner);
      return post.id;
    });
    return this.read(id, accountId);
  }

  async update(accountId: string, id: number, description: string): Promise<void> {
    const updated = await this.database.db
      .update(posts)
      .set({ description, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(posts.id, id), eq(posts.accountId, accountId)))
      .returning({ id: posts.id });
    if (!updated.length) throw this.notFound();
  }

  async remove(accountId: string, id: number): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const owner = and(eq(posts.id, id), eq(posts.accountId, accountId));
      const images = await tx
        .select({ id: postImages.uploadId })
        .from(postImages)
        .innerJoin(posts, eq(posts.id, postImages.postId))
        .where(owner);
      const ids = images.map((image) => image.id);
      // Match creation's upload lock order before locking the post itself.
      if (ids.length)
        await tx
          .select({ id: postImageUploads.id })
          .from(postImageUploads)
          .where(inArray(postImageUploads.id, ids))
          .orderBy(postImageUploads.id)
          .for('update');
      const [post] = await tx.select({ id: posts.id }).from(posts).where(owner).for('update');
      if (!post) throw this.notFound();
      await tx.delete(postImages).where(eq(postImages.postId, id));
      await tx.delete(posts).where(owner);
      if (ids.length)
        await tx
          .update(postImageUploads)
          .set({
            expiresAt: sql`greatest(clock_timestamp(), ${postImageUploads.createdAt} + interval '1 microsecond')`,
          })
          .where(inArray(postImageUploads.id, ids));
    });
    void this.cleanup.processBatch();
  }

  async read(id: number, viewerId?: string): Promise<PublicPost> {
    const rows = await this.query(viewerId)
      .where(and(this.visible(), eq(posts.id, id)))
      .limit(1);
    if (!rows.length) throw this.notFound();
    return (await this.views(rows, viewerId))[0];
  }

  async byIds(ids: number[], viewerId?: string): Promise<PublicPost[]> {
    if (!ids.length) return [];
    const rows = await this.query(viewerId).where(and(this.visible(), inArray(posts.id, ids)));
    const order = new Map(ids.map((id, index) => [id, index]));
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return this.views(rows, viewerId);
  }

  async page(page: PostPage, profileId?: number, viewerId?: string): Promise<PostsPage> {
    if (profileId !== undefined)
      await this.profilesService.requireVisibleProfile(String(profileId));
    return this.queryPage(
      page,
      viewerId,
      profileId === undefined ? undefined : eq(profiles.publicId, profileId),
    );
  }

  feed(page: PostPage, viewerId: string): Promise<PostsPage> {
    return this.queryPage(
      page,
      viewerId,
      or(eq(posts.accountId, viewerId), isFollowingSql(viewerId, posts.accountId)),
    );
  }

  private async queryPage(
    page: PostPage,
    viewerId?: string,
    authorFilter?: SQL,
  ): Promise<PostsPage> {
    const visible = and(this.visible(), authorFilter);
    let boundary: SQL | undefined;
    if (page.cursor) {
      // Compare the database timestamp directly; JS Date loses PostgreSQL microseconds.
      const position = sql`(SELECT ${posts.createdAt}, ${posts.id} FROM ${posts} WHERE ${posts.id} = ${page.cursor})`;
      boundary =
        page.direction === 'asc'
          ? sql`(${posts.createdAt}, ${posts.id}) > ${position}`
          : sql`(${posts.createdAt}, ${posts.id}) < ${position}`;
    }
    const order = page.direction === 'asc' ? asc : desc;
    const [rows, [count]] = await Promise.all([
      this.query(viewerId)
        .where(and(visible, boundary))
        .orderBy(order(posts.createdAt), order(posts.id))
        .limit(page.pageSize + 1),
      this.database.db
        .select({ count: sql<number>`count(*)::integer` })
        .from(posts)
        .innerJoin(accounts, eq(accounts.id, posts.accountId))
        .innerJoin(profiles, eq(profiles.accountId, posts.accountId))
        .where(visible),
    ]);
    // Validate after reading: deleting the boundary during the SELECT must not look like the end.
    if (page.cursor) {
      const [cursor] = await this.query(viewerId)
        .where(and(visible, eq(posts.id, page.cursor)))
        .limit(1);
      if (!cursor) throw new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the post list');
    }
    const selected = rows.slice(0, page.pageSize);
    return {
      items: await this.views(selected, viewerId),
      totalCount: count.count,
      pageSize: page.pageSize,
      nextCursor: rows.length > page.pageSize ? selected.at(-1)!.id : null,
    };
  }

  async image(
    postId: number,
    id: string,
  ): Promise<{ image: typeof postImageUploads.$inferSelect; stream: ReadStream }> {
    const [row] = await this.database.db
      .select({ image: postImageUploads })
      .from(postImages)
      .innerJoin(postImageUploads, eq(postImageUploads.id, postImages.uploadId))
      .innerJoin(posts, eq(posts.id, postImages.postId))
      .innerJoin(accounts, eq(accounts.id, posts.accountId))
      .innerJoin(profiles, eq(profiles.accountId, posts.accountId))
      .where(and(this.visible(), eq(postImages.postId, postId), eq(postImages.uploadId, id)));
    if (!row) throw this.notFound();
    try {
      const file = await this.storage.open(row.image.id);
      return { image: row.image, stream: file.createReadStream() };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        throw this.notFound();
      throw error;
    }
  }

  private query(viewerId?: string) {
    return this.database.db
      .select({
        id: posts.id,
        description: posts.description,
        location: posts.location,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        ownerId: profiles.publicId,
        userName: profiles.userName,
        avatarUploadId: profiles.avatarUploadId,
        isFollowing: isFollowingSql(viewerId, posts.accountId),
        commentsCount: commentCount(posts.id),
        isSaved: sql<boolean>`exists(select 1 from ${userSavedPosts} where ${userSavedPosts.postId} = ${posts.id} and ${userSavedPosts.accountId} = ${viewerId ?? null})`,
      })
      .from(posts)
      .innerJoin(accounts, eq(accounts.id, posts.accountId))
      .innerJoin(profiles, eq(profiles.accountId, posts.accountId));
  }

  private visible() {
    return and(isNull(accounts.blockedAt), isNotNull(accounts.emailVerifiedAt));
  }

  private async views(rows: PostRow[], viewerId?: string): Promise<PublicPost[]> {
    if (!rows.length) return [];
    const images = await this.database.db
      .select({ postId: postImages.postId, image: postImageUploads })
      .from(postImages)
      .innerJoin(postImageUploads, eq(postImageUploads.id, postImages.uploadId))
      .where(
        inArray(
          postImages.postId,
          rows.map(({ id }) => id),
        ),
      )
      .orderBy(postImages.postId, postImages.position);
    const grouped = new Map<number, UploadedPostImage[]>();
    for (const { postId, image } of images) {
      const items = grouped.get(postId) ?? [];
      items.push({
        uploadId: image.id,
        url: `/api/v1/posts/${postId}/images/${image.id}`,
        width: image.width,
        height: image.height,
        fileSize: image.fileSize,
        createdAt: image.createdAt.toISOString(),
      });
      grouped.set(postId, items);
    }
    const reactions = await this.likes.states(
      rows.map((row) => row.id),
      viewerId,
    );
    return rows.map(({ avatarUploadId, ...row }) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      images: grouped.get(row.id) ?? [],
      avatarOwner: avatarUploadId ? profileAvatarUrl(avatarUploadId) : null,
      ...reactions.get(row.id)!,
    }));
  }

  private notFound(): PublicHttpError {
    return new PublicHttpError(404, 'POST_NOT_FOUND', 'Post not found');
  }
}
