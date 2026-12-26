import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';

export interface AuthorStatistics {
  postsCount: number;
  followersCount: number;
  likesCount: number;
  commentsCount: number;
}

@Injectable()
export class StatisticsService {
  constructor(private readonly database: DatabaseService) {}

  async getForAuthor(accountId: string): Promise<AuthorStatistics> {
    // Independent aggregates share one statement snapshot and cannot multiply each other's rows.
    const { rows } = await this.database.pool.query<AuthorStatistics>(
      `SELECT
        (SELECT count(*)::integer FROM posts p WHERE p.account_id=$1) AS "postsCount",
        (SELECT count(*)::integer FROM user_follows f
          JOIN accounts a ON a.id=f.follower_id
          WHERE f.followed_id=$1 AND a.email_verified_at IS NOT NULL AND a.blocked_at IS NULL
        ) AS "followersCount",
        (SELECT count(*)::integer FROM post_likes l
          JOIN posts p ON p.id=l.post_id WHERE p.account_id=$1
        ) AS "likesCount",
        (SELECT count(*)::integer FROM post_comments c
          JOIN posts p ON p.id=c.post_id JOIN accounts a ON a.id=c.account_id
          WHERE p.account_id=$1 AND c.deleted_at IS NULL
            AND a.email_verified_at IS NOT NULL AND a.blocked_at IS NULL
        ) AS "commentsCount"`,
      [accountId],
    );
    return rows[0];
  }
}
