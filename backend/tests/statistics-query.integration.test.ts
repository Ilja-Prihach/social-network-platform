import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { DatabaseService } from '../src/infrastructure/database/database.service';
import { discoveryFixture } from './discovery.fixture';

test('author statistics query counts current totals without join fan-out', async (t) => {
  const f = await discoveryFixture();
  try {
    const modulePath = '../src/modules/statistics/statistics.service';
    const { StatisticsService } = await import(modulePath);
    const service = new StatisticsService({ pool: f.db } as DatabaseService);
    const totals = () => service.getForAuthor(f.owner.id);
    await f.db.query('DELETE FROM posts');
    await f.db.query('DELETE FROM user_follows');
    await t.test('empty current data is four numeric zeros', async () => {
      assert.deepEqual(await totals(), {
        postsCount: 0,
        followersCount: 0,
        likesCount: 0,
        commentsCount: 0,
      });
    });
    const { rows: actors } = await f.db.query(`SELECT a.id,p.user_name FROM accounts a
      JOIN profiles p ON p.account_id=a.id WHERE p.user_name IN ('FeedBlocked','FeedUnverified')`);
    const blocked = actors.find((a) => a.user_name === 'FeedBlocked')!.id;
    const unverified = actors.find((a) => a.user_name === 'FeedUnverified')!.id;
    const {
      rows: [extra],
    } = await f.db.query(
      "INSERT INTO accounts(email,email_verified_at) VALUES('StatsFollower@example.test',now()) RETURNING id",
    );
    await f.db.query("INSERT INTO profiles(account_id,user_name) VALUES($1,'StatsFollower')", [
      extra.id,
    ]);
    const first = await f.post(f.owner.id, 'First');
    const second = await f.post(f.owner.id, 'Second');
    const foreign = await f.post(f.other.id, 'Foreign');
    const comment = async (accountId: string, postId: number, rootId: number | null = null) => {
      const {
        rows: [row],
      } = await f.db.query(
        `INSERT INTO post_comments(account_id,post_id,text,request_id,request_hash,root_id,reply_to_id)
        VALUES($1,$2,'Stats comment',$3,$4,$5,$5) RETURNING id`,
        [accountId, postId, randomUUID(), 'a'.repeat(64), rootId],
      );
      return row.id as number;
    };
    let root!: number;
    await t.test(
      'independent aggregates isolate own posts and preserve the 2/3/3/3 example',
      async () => {
        for (const id of [f.followed.id, f.other.id, extra.id, blocked, unverified]) {
          await f.db.query('INSERT INTO user_follows(follower_id,followed_id) VALUES($1,$2)', [
            id,
            f.owner.id,
          ]);
        }
        await f.db.query(
          'INSERT INTO post_likes(post_id,account_id) VALUES($1,$2),($1,$3),($4,$5),($6,$2),($6,$7)',
          [first, f.followed.id, f.other.id, second, extra.id, foreign, f.owner.id],
        );
        root = await comment(f.followed.id, first);
        await comment(f.other.id, first);
        await comment(f.owner.id, first, root);
        await comment(blocked, first);
        await comment(unverified, first);
        await comment(f.owner.id, foreign);
        assert.deepEqual(await totals(), {
          postsCount: 2,
          followersCount: 3,
          likesCount: 3,
          commentsCount: 3,
        });
      },
    );
    await t.test(
      'stored likes remain counted while hidden followers and comments are excluded',
      async () => {
        await f.db.query('INSERT INTO post_likes(post_id,account_id) VALUES($1,$2),($1,$3)', [
          first,
          f.owner.id,
          blocked,
        ]);
        await f.db.query('UPDATE accounts SET blocked_at=now() WHERE id=$1', [f.followed.id]);
        assert.deepEqual(await totals(), {
          postsCount: 2,
          followersCount: 2,
          likesCount: 5,
          commentsCount: 2,
        });
        await f.db.query('UPDATE accounts SET blocked_at=NULL WHERE id=$1', [f.followed.id]);
      },
    );
    await t.test(
      'unlike and soft-deleted parent decrease counts but keep its visible reply',
      async () => {
        await f.db.query('DELETE FROM post_likes WHERE post_id=$1 AND account_id=$2', [
          first,
          f.followed.id,
        ]);
        await f.db.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [root]);
        assert.deepEqual(await totals(), {
          postsCount: 2,
          followersCount: 3,
          likesCount: 4,
          commentsCount: 2,
        });
      },
    );
    await t.test(
      'post deletion removes its interactions and unfollow changes only followers',
      async () => {
        await f.db.query('DELETE FROM posts WHERE id=$1', [first]);
        assert.deepEqual(await totals(), {
          postsCount: 1,
          followersCount: 3,
          likesCount: 1,
          commentsCount: 0,
        });
        await f.db.query('DELETE FROM user_follows WHERE follower_id=$1 AND followed_id=$2', [
          extra.id,
          f.owner.id,
        ]);
        assert.deepEqual(await totals(), {
          postsCount: 1,
          followersCount: 2,
          likesCount: 1,
          commentsCount: 0,
        });
      },
    );
  } finally {
    await f.close();
  }
});
