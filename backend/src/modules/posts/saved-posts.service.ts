import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PostsService } from './posts.service';
import { discoveryLimit, positionCursor, readPositionCursor } from './discovery.validation';
import { preciseTime, visibleAuthor } from './feed.service';
import { PublicHttpError } from '../../shared/public-http-error';

@Injectable()
export class SavedPostsService {
  constructor(private readonly database: DatabaseService, private readonly posts: PostsService) {}

  async set(viewer: string, postId: number, saved: boolean) {
    // Lock the live post through the membership write so concurrent deletion cannot leave a dangling save.
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(`SELECT p.id FROM posts p JOIN accounts a ON a.id=p.account_id
        JOIN profiles pr ON pr.account_id=a.id WHERE p.id=$1 AND ${visibleAuthor} FOR KEY SHARE OF p`, [postId]);
      if (!rows.length) throw new PublicHttpError(404, 'POST_NOT_FOUND', 'Post not found');
      if (saved) await client.query('INSERT INTO user_saved_posts(account_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [viewer, postId]);
      else await client.query('DELETE FROM user_saved_posts WHERE account_id=$1 AND post_id=$2', [viewer, postId]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
    return { isSaved: saved };
  }

  async page(query: Record<string, unknown>, viewer: string) {
    const limit = discoveryLimit(query, ['cursor', 'limit']);
    const cursor = readPositionCursor(query.cursor, 'saved-posts');
    const { rows } = await this.database.pool.query(`SELECT p.id,${preciseTime('s.created_at')} AS time
      FROM user_saved_posts s JOIN posts p ON p.id=s.post_id JOIN accounts a ON a.id=p.account_id JOIN profiles pr ON pr.account_id=a.id
      WHERE s.account_id=$1 AND ${visibleAuthor} AND ($2::timestamptz IS NULL OR (s.created_at,p.id)<($2::timestamptz,$3::int))
      ORDER BY s.created_at DESC,p.id DESC LIMIT $4`, [viewer, cursor?.time ?? null, cursor?.id ?? null, limit + 1]);
    const selected = rows.slice(0, limit), last = selected.at(-1);
    return { items: await this.posts.byIds(selected.map((p) => p.id), viewer),
      nextCursor: rows.length > limit && last ? positionCursor('saved-posts', { id: last.id, time: last.time }) : null };
  }
}
