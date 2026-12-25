import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PostsService } from './posts.service';
import { feedCursor, feedWindowStart, type FeedPageInput } from './feed.validation';
import { discoveryLimit, positionCursor, readPositionCursor } from './discovery.validation';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';

// Explicit Unicode collation makes case folding/classes independent of the database locale.
export const hashtagRows = `regexp_matches(normalize(p.description, NFC) COLLATE "pg_c_utf8", '#([[:alnum:]_]+)', 'g') AS m(value)`;
export const hashtagValue = `lower(m.value[1] COLLATE "pg_c_utf8")`;
export const visibleAuthor = 'a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL';
export const preciseTime = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

@Injectable()
export class FeedService {
  constructor(private readonly database: DatabaseService, private readonly posts: PostsService) {}

  async page(page: FeedPageInput, viewer?: string) {
    if (page.tab === 'following' && !viewer) throw new PublicHttpError(401, 'SESSION_REQUIRED', 'Sign in to see following');
    const following = `EXISTS(SELECT 1 FROM user_follows f WHERE f.follower_id=$1::uuid AND f.followed_id=p.account_id)`;
    const author = page.tab === 'following' ? following : page.tab === 'for-you' && viewer
      ? `(p.account_id=$1::uuid OR ${following})` : 'TRUE';
    const where = `${visibleAuthor} AND ${author} AND p.created_at <= $2::timestamptz
      AND ($3::timestamptz IS NULL OR p.created_at >= $3::timestamptz)
      AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM ${hashtagRows} WHERE ${hashtagValue}=$4))`;
    const cte = `WITH eligible AS (SELECT p.id,p.created_at,
      (SELECT count(*)::int FROM post_likes l WHERE l.post_id=p.id) AS score
      FROM posts p JOIN accounts a ON a.id=p.account_id JOIN profiles pr ON pr.account_id=a.id WHERE ${where})`;
    const params = [viewer ?? null, page.asOf, page.tab === 'popular' ? feedWindowStart(page.asOf) : null, page.tag];
    // Keep $1 typed even in public tabs, where the author filter does not use it.
    const typedCte = cte.replace('WHERE ' + where, 'WHERE ($1::uuid IS NULL OR $1::uuid IS NOT NULL) AND ' + where);
    const before = page.before;
    const boundary = before ? page.tab === 'popular'
      ? '(score,created_at,id)<($5::int,$6::timestamptz,$7::int)'
      : '(created_at,id)<($6::timestamptz,$7::int) AND $5::int>=0' : 'TRUE';
    const args = before ? [...params, before.likesCount, before.createdAt, before.id] : params;
    const order = page.tab === 'popular' ? 'score DESC,created_at DESC,id DESC' : 'created_at DESC,id DESC';
    const [result, count] = await Promise.all([
      this.database.pool.query(`${typedCte} SELECT id,score,${preciseTime('created_at')} AS time FROM eligible WHERE ${boundary} ORDER BY ${order} LIMIT $${args.length + 1}`, [...args, page.pageSize + 1]),
      this.database.pool.query(`${typedCte} SELECT count(*)::int AS count FROM eligible`, params),
    ]);
    const selected = result.rows.slice(0, page.pageSize);
    const last = selected.at(-1);
    return {
      items: await this.posts.byIds(selected.map((p) => p.id), viewer),
      totalCount: count.rows[0].count as number, pageSize: page.pageSize, asOf: page.asOf,
      nextCursor: result.rows.length > page.pageSize && last ? feedCursor(page, { id: last.id, createdAt: last.time, likesCount: last.score }) : null,
    };
  }

  async tags(query: Record<string, unknown>) {
    const limit = discoveryLimit(query, ['limit'], 10);
    const { rows } = await this.database.pool.query(`SELECT * FROM (SELECT ${hashtagValue} AS tag,count(DISTINCT p.id)::int AS "postsCount"
      FROM posts p JOIN accounts a ON a.id=p.account_id JOIN profiles pr ON pr.account_id=a.id
      CROSS JOIN LATERAL ${hashtagRows} WHERE ${visibleAuthor} AND p.created_at BETWEEN now()-interval '7 days' AND now()
      GROUP BY tag) tags ORDER BY "postsCount" DESC,tag COLLATE "C" LIMIT $1`, [limit]);
    return { items: rows };
  }

  async recommendations(query: Record<string, unknown>, viewer?: string) {
    const limit = discoveryLimit(query, ['limit', 'cursor'], 5);
    const cursor = readPositionCursor(query.cursor, 'recommendations');
    const { rows } = await this.database.pool.query(`SELECT pr.public_id AS "profileId",pr.user_name AS "userName",pr.avatar_upload_id AS avatar,
      ${preciseTime('a.created_at')} AS time FROM profiles pr JOIN accounts a ON a.id=pr.account_id
      WHERE ${visibleAuthor} AND ($1::uuid IS NULL OR (a.id<>$1 AND NOT EXISTS(SELECT 1 FROM user_follows f WHERE f.follower_id=$1 AND f.followed_id=a.id)))
      AND ($2::timestamptz IS NULL OR (a.created_at,pr.public_id)<($2::timestamptz,$3::int))
      ORDER BY a.created_at DESC,pr.public_id DESC LIMIT $4`, [viewer ?? null, cursor?.time ?? null, cursor?.id ?? null, limit + 1]);
    const selected = rows.slice(0, limit), last = selected.at(-1);
    return { items: selected.map((p) => ({ profileId: p.profileId, userName: p.userName, avatar: p.avatar ? profileAvatarUrl(p.avatar) : null, isFollowing: false })),
      nextCursor: rows.length > limit && last ? positionCursor('recommendations', { id: last.profileId, time: last.time }) : null };
  }
}
