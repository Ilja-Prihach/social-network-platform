import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PostsService } from './posts.service';
import { discoveryLimit, invalidDiscovery, invalidDiscoveryCursor } from './discovery.validation';
import { hashtagRows, hashtagValue, visibleAuthor } from './feed.service';
import { profileAvatarUrl } from '../identity/profile-avatar';

@Injectable()
export class DiscoverySearchService {
  constructor(private readonly database: DatabaseService, private readonly posts: PostsService) {}

  async search(query: Record<string, unknown>, viewer?: string) {
    const limit = discoveryLimit(query, ['q', 'kind', 'cursor', 'limit']);
    if (typeof query.q !== 'string' || query.q.includes('\0') || Buffer.from(query.q).toString('utf8') !== query.q) throw invalidDiscovery();
    const q = query.q.trim().normalize('NFC');
    if (Array.from(q).length < 2 || Array.from(q).length > 100) throw invalidDiscovery();
    const kind = query.kind === undefined ? 'posts' : query.kind;
    if (kind !== 'posts' && kind !== 'profiles' && kind !== 'tags') throw invalidDiscovery();
    const scope = JSON.stringify([kind, q]);
    let after: string | number | null = null;
    if (query.cursor !== undefined) {
      try {
        if (typeof query.cursor !== 'string' || query.cursor.length > 4096 || !/^[\w-]+$/.test(query.cursor)) throw invalidDiscoveryCursor();
        const bytes = Buffer.from(query.cursor, 'base64url');
        if (bytes.toString('base64url') !== query.cursor) throw invalidDiscoveryCursor();
        const c = JSON.parse(bytes.toString('utf8'));
        if (!c || Object.keys(c).length !== 3 || c.version !== 1 || c.scope !== scope ||
          (kind === 'tags' ? typeof c.after !== 'string' || !c.after || c.after.length > 500 || !/^[\p{L}\p{N}_]+$/u.test(c.after) || c.after !== c.after.normalize('NFC').toLowerCase() : !Number.isInteger(c.after) || c.after < 1 || c.after > 2147483647)) throw invalidDiscoveryCursor();
        after = c.after;
      } catch { throw invalidDiscoveryCursor(); }
    }
    const cursor = (value: string | number) => Buffer.from(JSON.stringify({ version: 1, scope, after: value })).toString('base64url');
    const match = (column: string) => `strpos(lower(normalize(${column}, NFC) COLLATE "pg_c_utf8"),lower($1::text COLLATE "pg_c_utf8"))>0`;
    if (kind === 'posts') {
      const { rows } = await this.database.pool.query(`SELECT p.id FROM posts p JOIN accounts a ON a.id=p.account_id JOIN profiles pr ON pr.account_id=a.id
        WHERE ${visibleAuthor} AND ${match('p.description')} AND ($2::int IS NULL OR p.id<$2) ORDER BY p.id DESC LIMIT $3`, [q, after, limit + 1]);
      const selected = rows.slice(0, limit);
      return { kind, items: await this.posts.byIds(selected.map((p) => p.id), viewer), nextCursor: rows.length > limit ? cursor(selected.at(-1)!.id) : null };
    }
    if (kind === 'profiles') {
      const { rows } = await this.database.pool.query(`SELECT pr.public_id AS "profileId",pr.user_name AS "userName",pr.avatar_upload_id AS avatar,
        EXISTS(SELECT 1 FROM user_follows f WHERE f.follower_id=$4::uuid AND f.followed_id=a.id) AS "isFollowing"
        FROM profiles pr JOIN accounts a ON a.id=pr.account_id WHERE ${visibleAuthor} AND ${match('pr.user_name')}
        AND ($2::int IS NULL OR pr.public_id<$2) ORDER BY pr.public_id DESC LIMIT $3`, [q, after, limit + 1, viewer ?? null]);
      const selected = rows.slice(0, limit);
      return { kind, items: selected.map((p) => ({ profileId: p.profileId, userName: p.userName, avatar: p.avatar ? profileAvatarUrl(p.avatar) : null, isFollowing: p.isFollowing })), nextCursor: rows.length > limit ? cursor(selected.at(-1)!.profileId) : null };
    }
    const { rows } = await this.database.pool.query(`SELECT * FROM (SELECT ${hashtagValue} AS tag,count(DISTINCT p.id)::int AS "postsCount"
      FROM posts p JOIN accounts a ON a.id=p.account_id JOIN profiles pr ON pr.account_id=a.id CROSS JOIN LATERAL ${hashtagRows}
      WHERE ${visibleAuthor} AND p.created_at BETWEEN now()-interval '7 days' AND now() GROUP BY tag) tags
      WHERE ${match('tag')} AND ($2::text IS NULL OR tag COLLATE "C">$2 COLLATE "C") ORDER BY tag COLLATE "C" LIMIT $3`, [q, after, limit + 1]);
    const selected = rows.slice(0, limit);
    return { kind, items: selected, nextCursor: rows.length > limit ? cursor(selected.at(-1)!.tag) : null };
  }
}
