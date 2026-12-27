import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { profiles } from '../src/infrastructure/database/schema';
import { REACTION_EMOJIS } from '../src/shared/reaction-emoji';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const token = 'a'.repeat(64);

async function rejected(
  client: PoolClient,
  text: string,
  values: unknown[],
  code: string,
  constraint: string,
): Promise<void> {
  await client.query('SAVEPOINT expected_failure');
  try {
    await assert.rejects(client.query(text, values), { code, constraint });
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT expected_failure');
    await client.query('RELEASE SAVEPOINT expected_failure');
  }
}

test('identity migration and PostgreSQL integrity constraints', async (t) => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    'Set TEST_DATABASE_URL to an isolated PostgreSQL server with permission to create test databases',
  );
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  const databaseName = `identity_test_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
  databaseUrl.pathname = `/${databaseName}`;
  let database: Pool | undefined;
  let created = false;
  const previousMigrations = await mkdtemp(resolve(tmpdir(), 'profile-migrations-'));
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    database = new Pool({ connectionString: databaseUrl.toString(), max: 4 });
    const db = drizzle({ client: database });
    const migrationsFolder = resolve(process.cwd(), 'migrations');
    const journalSource = JSON.parse(
      await readFile(resolve(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ) as { entries: Array<{ idx: number; tag: string }> };
    await mkdir(resolve(previousMigrations, 'meta'));
    const oldEntries = journalSource.entries.filter((entry) => entry.idx < 2);
    assert.equal(oldEntries.length, 2);
    await writeFile(
      resolve(previousMigrations, 'meta/_journal.json'),
      JSON.stringify({ ...journalSource, entries: oldEntries }),
    );
    for (const entry of oldEntries)
      await copyFile(
        resolve(migrationsFolder, `${entry.tag}.sql`),
        resolve(previousMigrations, `${entry.tag}.sql`),
      );
    await migrate(db, { migrationsFolder: previousMigrations });
    const existing = await database.query(
      `WITH account AS (
        INSERT INTO accounts (email) VALUES ('Migrated@example.test') RETURNING id
      ) INSERT INTO profiles (account_id,user_name)
        SELECT id,'MigratedUser' FROM account RETURNING account_id,user_name,created_at`,
    );
    // Apply the previously released public-ID migration before adding the new fields.
    const publicIdEntry = journalSource.entries.find((entry) => entry.idx === 2)!;
    await copyFile(
      resolve(migrationsFolder, `${publicIdEntry.tag}.sql`),
      resolve(previousMigrations, `${publicIdEntry.tag}.sql`),
    );
    await writeFile(
      resolve(previousMigrations, 'meta/_journal.json'),
      JSON.stringify({ ...journalSource, entries: [...oldEntries, publicIdEntry] }),
    );
    await migrate(db, { migrationsFolder: previousMigrations });
    const beforeNewFields = await database.query(
      'SELECT public_id FROM profiles WHERE account_id=$1',
      [existing.rows[0].account_id],
    );
    const previousEntries = journalSource.entries.filter((entry) => entry.idx < 5);
    for (const entry of previousEntries.filter((entry) => entry.idx >= 3))
      await copyFile(
        resolve(migrationsFolder, `${entry.tag}.sql`),
        resolve(previousMigrations, `${entry.tag}.sql`),
      );
    await writeFile(
      resolve(previousMigrations, 'meta/_journal.json'),
      JSON.stringify({ ...journalSource, entries: previousEntries }),
    );
    await migrate(db, { migrationsFolder: previousMigrations });
    const existingImage = await database.query(
      "INSERT INTO post_image_uploads(account_id,mime_type,file_size,width,height) VALUES($1,'image/png',1024,640,480) RETURNING *",
      [existing.rows[0].account_id],
    );
    await migrate(db, { migrationsFolder });
    assert.deepEqual(
      (
        await database.query('SELECT * FROM post_image_uploads WHERE id=$1', [
          existingImage.rows[0].id,
        ])
      ).rows,
      existingImage.rows,
      'Post migration must preserve existing draft uploads',
    );
    const upgraded = await database.query(
      'SELECT account_id,user_name,created_at,public_id FROM profiles WHERE account_id=$1',
      [existing.rows[0].account_id],
    );
    const { public_id: backfilledId, ...preservedProfile } = upgraded.rows[0];
    assert.deepEqual(
      preservedProfile,
      existing.rows[0],
      'Migration must preserve existing profile data',
    );
    assert.ok(Number.isInteger(backfilledId) && backfilledId > 0);
    assert.equal(backfilledId, beforeNewFields.rows[0].public_id);
    assert.deepEqual(
      (
        await database.query(
          'SELECT first_name,last_name,country,city,region,date_of_birth,about_me FROM profiles WHERE account_id=$1',
          [existing.rows[0].account_id],
        )
      ).rows,
      [
        {
          first_name: '',
          last_name: '',
          country: null,
          city: null,
          region: '',
          date_of_birth: null,
          about_me: '',
        },
      ],
      'Existing profiles must remain valid without inventing personal information',
    );
    await migrate(db, { migrationsFolder });
    assert.deepEqual(
      (
        await database.query('SELECT public_id FROM profiles WHERE account_id=$1', [
          existing.rows[0].account_id,
        ])
      ).rows,
      [{ public_id: backfilledId }],
      'Reapplying migrations must preserve public identifiers',
    );
    await t.test(
      'database allocates distinct positive profile IDs during concurrent inserts',
      async () => {
        const createdProfiles = await Promise.all(
          Array.from({ length: 8 }, (_, index) =>
            database!.query<{ public_id: number }>(
              `WITH account AS (
            INSERT INTO accounts (email) VALUES ($1) RETURNING id
          ) INSERT INTO profiles (account_id,user_name)
            SELECT id,$2 FROM account RETURNING public_id`,
              [`Concurrent_${index}@example.test`, `Concurrent_${index}`],
            ),
          ),
        );
        const ids = createdProfiles.map((result) => result.rows[0].public_id);
        assert.equal(new Set([backfilledId, ...ids]).size, ids.length + 1);
        assert.ok(ids.every((id) => Number.isInteger(id) && id > backfilledId));
        const column = await database!.query(
          "SELECT is_identity,identity_generation,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='public_id'",
        );
        assert.deepEqual(column.rows, [
          { is_identity: 'YES', identity_generation: 'ALWAYS', is_nullable: 'NO' },
        ]);
      },
    );
    const journal = await database.query(
      'SELECT count(*)::integer AS count FROM drizzle.__drizzle_migrations',
    );
    assert.deepEqual(journal.rows, [{ count: journalSource.entries.length }]);
    const tables = await database.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    assert.deepEqual(
      tables.rows.map((row: { table_name: string }) => row.table_name),
      [
        'accounts',
        'conversation_members',
        'conversation_message_pins',
        'conversation_preferences',
        'conversations',
        'direct_conversations',
        'email_verifications',
        'google_identities',
        'google_oauth_intents',
        'message_attachments',
        'message_hides',
        'message_reactions',
        'message_receipts',
        'message_uploads',
        'messages',
        'notifications',
        'password_credentials',
        'password_recoveries',
        'password_recovery_mail_outbox',
        'post_comment_reactions',
        'post_comments',
        'post_image_uploads',
        'post_images',
        'post_likes',
        'posts',
        'profiles',
        'push_deliveries',
        'push_preferences',
        'push_subscriptions',
        'registration_mail_outbox',
        'sessions',
        'user_follows',
        'user_saved_posts',
      ],
    );

    const client = await database.connect();
    try {
      async function scenario(name: string, run: (accountId: string) => Promise<void>) {
        await t.test(name, async () => {
          await client.query('BEGIN');
          try {
            const account = await client.query(
              "INSERT INTO accounts (email) VALUES ('User@example.test') RETURNING *",
            );
            const row = account.rows[0];
            assert.match(row.id, uuidPattern);
            assert.ok(row.created_at instanceof Date);
            assert.equal(row.email_verified_at, null);
            assert.equal(row.blocked_at, null);
            await run(row.id);
          } finally {
            await client.query('ROLLBACK');
          }
        });
      }

      await scenario('password recovery and mail outbox enforce integrity', async (accountId) => {
        const insert = `INSERT INTO password_recoveries(account_id,email,token_hash,expires_at)
          VALUES($1,'User@example.test',$2,now()+interval '30 minutes') RETURNING *`;
        await rejected(
          client,
          insert,
          [randomUUID(), token],
          '23503',
          'password_recoveries_account_id_accounts_id_fk',
        );
        const {
          rows: [recovery],
        } = await client.query(insert, [accountId, token]);
        assert.match(recovery.id, uuidPattern);
        assert.ok(recovery.created_at instanceof Date);
        assert.equal(recovery.consumed_at, null);
        assert.equal(recovery.revoked_at, null);
        await rejected(
          client,
          insert,
          [accountId, token],
          '23505',
          'password_recoveries_token_unique',
        );
        for (const hash of ['', 'A'.repeat(64), 'a'.repeat(63), 'g'.repeat(64)]) {
          await rejected(
            client,
            'UPDATE password_recoveries SET token_hash=$1 WHERE id=$2',
            [hash, recovery.id],
            '23514',
            'password_recoveries_hash_format',
          );
        }
        for (const email of ['', ' ', '\t\n', ' User@example.test', 'User@example.test\n']) {
          await rejected(
            client,
            'UPDATE password_recoveries SET email=$1 WHERE id=$2',
            [email, recovery.id],
            '23514',
            'password_recoveries_email_trimmed',
          );
        }
        for (const [column, value, constraint] of [
          ['expires_at', 'created_at', 'password_recoveries_expiry'],
          ['consumed_at', "created_at-interval '1 second'", 'password_recoveries_consumed'],
          ['revoked_at', "created_at-interval '1 second'", 'password_recoveries_revoked'],
        ]) {
          await rejected(
            client,
            `UPDATE password_recoveries SET ${column}=${value} WHERE id=$1`,
            [recovery.id],
            '23514',
            constraint,
          );
        }
        const mailInsert = `INSERT INTO password_recovery_mail_outbox(recovery_id,encrypted_payload)
          VALUES($1,$2) RETURNING *`;
        await rejected(
          client,
          mailInsert,
          [randomUUID(), 'encrypted'],
          '23503',
          'password_recovery_mail_outbox_recovery_id_password_recoveries_id_fk'.slice(0, 63),
        );
        const {
          rows: [mail],
        } = await client.query(mailInsert, [recovery.id, 'encrypted']);
        assert.equal(mail.attempts, 0);
        assert.equal(mail.delivered_at, null);
        assert.equal(mail.locked_until, null);
        assert.deepEqual(mail.next_attempt_at, mail.created_at);
        await rejected(
          client,
          mailInsert,
          [recovery.id, 'another'],
          '23505',
          'password_recovery_mail_outbox_recovery_unique',
        );
        await rejected(
          client,
          'UPDATE password_recovery_mail_outbox SET attempts=-1 WHERE id=$1',
          [mail.id],
          '23514',
          'password_recovery_mail_outbox_attempts_nonnegative',
        );
        await rejected(
          client,
          "UPDATE password_recovery_mail_outbox SET encrypted_payload='' WHERE id=$1",
          [mail.id],
          '23514',
          'password_recovery_mail_outbox_payload_nonempty',
        );
        await rejected(
          client,
          'DELETE FROM accounts WHERE id=$1',
          [accountId],
          '23503',
          'password_recoveries_account_id_accounts_id_fk',
        );
        await rejected(
          client,
          'DELETE FROM password_recoveries WHERE id=$1',
          [recovery.id],
          '23503',
          'password_recovery_mail_outbox_recovery_id_password_recoveries_id_fk'.slice(0, 63),
        );
        await client.query('DELETE FROM password_recovery_mail_outbox WHERE id=$1', [mail.id]);
        await client.query('DELETE FROM password_recoveries WHERE id=$1', [recovery.id]);
      });

      await scenario(
        'comment reactions enforce one choice and preserve deduplicated notification history',
        async (accountId) => {
          const {
            rows: [post],
          } = await client.query(
            "INSERT INTO posts(account_id,description) VALUES($1,'Reactions') RETURNING id",
            [accountId],
          );
          const { rows: comments } = await client.query(
            "INSERT INTO post_comments(post_id,account_id,text,request_id,request_hash) VALUES($1,$2,'First',$3,$5),($1,$2,'Second',$4,$5) RETURNING id",
            [post.id, accountId, randomUUID(), randomUUID(), token],
          );
          const {
            rows: [actor],
          } = await client.query(
            "INSERT INTO accounts(email) VALUES('Reactor@example.test') RETURNING id",
          );
          const insert =
            'INSERT INTO post_comment_reactions(comment_id,account_id,emoji) VALUES($1,$2,$3)';
          const target = comments[0].id;
          await client.query(insert, [target, actor.id, REACTION_EMOJIS[0]]);
          for (const emoji of REACTION_EMOJIS) {
            await client.query(
              'UPDATE post_comment_reactions SET emoji=$1 WHERE comment_id=$2 AND account_id=$3',
              [emoji, target, actor.id],
            );
            assert.deepEqual(
              (
                await client.query(
                  'SELECT emoji FROM post_comment_reactions WHERE comment_id=$1 AND account_id=$2',
                  [target, actor.id],
                )
              ).rows,
              [{ emoji }],
            );
          }
          await rejected(
            client,
            insert,
            [target, actor.id, '👍'],
            '23505',
            'post_comment_reactions_comment_id_account_id_pk',
          );
          await rejected(
            client,
            insert,
            [2147483647, actor.id, '👍'],
            '23503',
            'post_comment_reactions_comment_id_post_comments_id_fk',
          );
          await rejected(
            client,
            insert,
            [target, randomUUID(), '👍'],
            '23503',
            'post_comment_reactions_account_id_accounts_id_fk',
          );
          for (const emoji of ['', '❤', '👍👍', '🔥 ', 'other']) {
            await rejected(
              client,
              'UPDATE post_comment_reactions SET emoji=$1 WHERE comment_id=$2 AND account_id=$3',
              [emoji, target, actor.id],
              '23514',
              'post_comment_reactions_emoji',
            );
          }
          // Reacting to your own comment is allowed; a different actor has an independent choice.
          await client.query(insert, [target, accountId, '❤️']);
          assert.equal(
            (
              await client.query('SELECT * FROM post_comment_reactions WHERE comment_id=$1', [
                target,
              ])
            ).rowCount,
            2,
          );
          const notice = `INSERT INTO notifications(kind,actor_id,recipient_id,actor_name,post_id,comment_id,source_comment_id,read_at)
            VALUES($1,$2,$3,'Reactor',$4,$5,$5,now()) RETURNING *`;
          const {
            rows: [firstNotice],
          } = await client.query(notice, [
            'comment-reaction',
            actor.id,
            accountId,
            post.id,
            target,
          ]);
          await rejected(
            client,
            notice,
            ['comment-reaction', actor.id, accountId, post.id, target],
            '23505',
            'notifications_actor_comment_reaction_unique',
          );
          await client.query(
            'DELETE FROM post_comment_reactions WHERE comment_id=$1 AND account_id=$2',
            [target, actor.id],
          );
          await client.query(insert, [target, actor.id, '😮']);
          await rejected(
            client,
            notice,
            ['comment-reaction', actor.id, accountId, post.id, target],
            '23505',
            'notifications_actor_comment_reaction_unique',
          );
          assert.deepEqual(
            (await client.query('SELECT * FROM notifications WHERE id=$1', [firstNotice.id])).rows,
            [firstNotice],
          );
          // Another target is independent, and ordinary comment history keeps its existing policy.
          await client.query(notice, [
            'comment-reaction',
            actor.id,
            accountId,
            post.id,
            comments[1].id,
          ]);
          await client.query(notice, ['post-comment', actor.id, accountId, post.id, target]);
          await client.query(notice, ['post-comment', actor.id, accountId, post.id, target]);
          await client.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [
            target,
          ]);
          assert.equal(
            (
              await client.query('SELECT * FROM post_comment_reactions WHERE comment_id=$1', [
                target,
              ])
            ).rowCount,
            2,
          );
          const history = (await client.query('SELECT * FROM notifications ORDER BY id')).rows;
          await client.query('DELETE FROM posts WHERE id=$1', [post.id]);
          await client.query('SET CONSTRAINTS ALL IMMEDIATE');
          assert.equal((await client.query('SELECT * FROM post_comment_reactions')).rowCount, 0);
          assert.deepEqual(
            (await client.query('SELECT * FROM notifications ORDER BY id')).rows,
            history.map((row) => ({
              ...row,
              post_id: null,
              comment_id: null,
              source_comment_id: null,
            })),
          );
        },
      );

      await scenario(
        'reply links retain deleted anchors and post deletion preserves notification history',
        async (accountId) => {
          const {
            rows: [post],
          } = await client.query(
            "INSERT INTO posts(account_id,description) VALUES($1,'Thread') RETURNING id",
            [accountId],
          );
          const insert = `INSERT INTO post_comments(post_id,account_id,request_id,request_hash,text,root_id,reply_to_id)
            VALUES($1,$2,$3,$4,'Comment',$5,$6) RETURNING id`;
          const create = async (root: number | null, target: number | null) => {
            const {
              rows: [comment],
            } = await client.query(insert, [post.id, accountId, randomUUID(), token, root, target]);
            return comment.id as number;
          };
          const root = await create(null, null);
          const first = await create(root, root);
          const second = await create(root, first);
          for (const [rootId, targetId] of [
            [root, null],
            [null, root],
          ])
            await rejected(
              client,
              insert,
              [post.id, accountId, randomUUID(), token, rootId, targetId],
              '23514',
              'post_comments_reply_links',
            );
          for (const field of ['root_id', 'reply_to_id']) {
            await rejected(
              client,
              `UPDATE post_comments SET ${field}=id WHERE id=$1`,
              [first],
              '23514',
              'post_comments_reply_links',
            );
            await rejected(
              client,
              `UPDATE post_comments SET ${field}=$1 WHERE id=$2`,
              [2147483647, first],
              '23503',
              `post_comments_${field}_post_comments_id_fk`,
            );
          }
          await client.query("UPDATE post_comments SET text='',deleted_at=now() WHERE id=$1", [
            root,
          ]);
          assert.deepEqual(
            (
              await client.query('SELECT id FROM post_comments WHERE root_id=$1 ORDER BY id', [
                root,
              ])
            ).rows,
            [{ id: first }, { id: second }],
          );
          const {
            rows: [recipient],
          } = await client.query(
            "INSERT INTO accounts(email) VALUES('Recipient@example.test') RETURNING id",
          );
          const {
            rows: [notification],
          } = await client.query(
            `INSERT INTO notifications(kind,actor_id,recipient_id,actor_name,post_id,comment_id,source_comment_id,read_at)
             VALUES('comment-reply',$1,$2,'Replier',$3,$4,$4,now()) RETURNING *`,
            [accountId, recipient.id, post.id, second],
          );
          await client.query('DELETE FROM posts WHERE id=$1', [post.id]);
          await client.query('SET CONSTRAINTS ALL IMMEDIATE');
          assert.equal(
            (await client.query('SELECT id FROM post_comments WHERE post_id=$1', [post.id]))
              .rowCount,
            0,
          );
          assert.deepEqual(
            (await client.query('SELECT * FROM notifications WHERE id=$1', [notification.id])).rows,
            [{ ...notification, post_id: null, comment_id: null, source_comment_id: null }],
          );
          await rejected(
            client,
            'UPDATE notifications SET comment_id=$1 WHERE id=$2',
            [second, notification.id],
            '23503',
            'notifications_comment_id_post_comments_id_fk',
          );
        },
      );

      await scenario(
        'post likes are unique, require existing records and follow post deletion',
        async (accountId) => {
          const {
            rows: [post],
          } = await client.query(
            "INSERT INTO posts(account_id,description) VALUES($1,'Liked post') RETURNING id",
            [accountId],
          );
          await client.query('INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)', [
            post.id,
            accountId,
          ]);
          await rejected(
            client,
            'INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)',
            [post.id, accountId],
            '23505',
            'post_likes_post_id_account_id_pk',
          );
          await rejected(
            client,
            'INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)',
            [2147483647, accountId],
            '23503',
            'post_likes_post_id_posts_id_fk',
          );
          await rejected(
            client,
            'INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)',
            [post.id, randomUUID()],
            '23503',
            'post_likes_account_id_accounts_id_fk',
          );
          await client.query('DELETE FROM posts WHERE id=$1', [post.id]);
          assert.equal(
            (await client.query('SELECT post_id FROM post_likes WHERE post_id=$1', [post.id]))
              .rowCount,
            0,
          );
        },
      );

      await scenario(
        'posts preserve image order and prevent attachment reuse or orphan metadata',
        async (accountId) => {
          const {
            rows: [post],
          } = await client.query(
            "INSERT INTO posts(account_id,description,location) VALUES($1,'Описание','Минск') RETURNING *",
            [accountId],
          );
          assert.ok(Number.isInteger(post.id) && post.id > 0);
          assert.equal(post.location, 'Минск');
          assert.deepEqual(post.updated_at, post.created_at);
          const { rows: images } = await client.query(
            "INSERT INTO post_image_uploads(account_id,mime_type,file_size,width,height) VALUES($1,'image/jpeg',1,1,1),($1,'image/png',1,1,1) RETURNING id",
            [accountId],
          );
          await client.query(
            'INSERT INTO post_images(upload_id,post_id,position) VALUES($1,$2,0),($3,$2,1)',
            [images[0].id, post.id, images[1].id],
          );
          assert.deepEqual(
            (
              await client.query(
                'SELECT upload_id FROM post_images WHERE post_id=$1 ORDER BY position',
                [post.id],
              )
            ).rows.map((row) => row.upload_id),
            images.map((image) => image.id),
          );
          await client.query('UPDATE post_image_uploads SET expires_at=NULL WHERE id=$1', [
            images[0].id,
          ]);
          assert.equal(
            (
              await client.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [
                images[0].id,
              ])
            ).rows[0].expires_at,
            null,
          );
          await rejected(
            client,
            'INSERT INTO post_images(upload_id,post_id,position) VALUES($1,$2,2)',
            [images[0].id, post.id],
            '23505',
            'post_images_pkey',
          );
          await rejected(
            client,
            'UPDATE post_images SET position=0 WHERE upload_id=$1',
            [images[1].id],
            '23505',
            'post_images_position_unique',
          );
          for (const position of [-1, 10])
            await rejected(
              client,
              'UPDATE post_images SET position=$1 WHERE upload_id=$2',
              [position, images[1].id],
              '23514',
              'post_images_position_range',
            );
          await rejected(
            client,
            'DELETE FROM post_image_uploads WHERE id=$1',
            [images[0].id],
            '23503',
            'post_images_upload_id_post_image_uploads_id_fk',
          );
          await rejected(
            client,
            'DELETE FROM posts WHERE id=$1',
            [post.id],
            '23503',
            'post_images_post_id_posts_id_fk',
          );
          for (const description of ['', ' ', 'x'.repeat(501)])
            await rejected(
              client,
              'UPDATE posts SET description=$1 WHERE id=$2',
              [description, post.id],
              '23514',
              'posts_description_length',
            );
          await rejected(
            client,
            'UPDATE posts SET account_id=$1 WHERE id=$2',
            [randomUUID(), post.id],
            '23503',
            'posts_account_id_accounts_id_fk',
          );
        },
      );

      await scenario(
        'post image uploads retain their owner, metadata and expiry',
        async (accountId) => {
          const inserted = await client.query(
            `INSERT INTO post_image_uploads (account_id,mime_type,file_size,width,height)
           VALUES ($1,'image/jpeg',1024,640,480)
           RETURNING *, expires_at = created_at + interval '30 days' AS default_expiry`,
            [accountId],
          );
          const image = inserted.rows[0];
          assert.match(image.id, uuidPattern);
          assert.equal(image.account_id, accountId);
          assert.equal(image.default_expiry, true);
          assert.equal(image.mime_type, 'image/jpeg');
          assert.equal(image.file_size, 1024);
          assert.equal(image.width, 640);
          assert.equal(image.height, 480);
          await client.query('UPDATE post_image_uploads SET mime_type=$1 WHERE id=$2', [
            'image/webp',
            image.id,
          ]);
          for (const [column, value, constraint] of [
            ['mime_type', 'image/svg+xml', 'post_image_uploads_mime_type'],
            ['file_size', 0, 'post_image_uploads_file_size_positive'],
            ['file_size', -1, 'post_image_uploads_file_size_positive'],
            ['width', 0, 'post_image_uploads_dimensions_positive'],
            ['height', -1, 'post_image_uploads_dimensions_positive'],
            ['expires_at', image.created_at, 'post_image_uploads_expiry'],
          ] as const) {
            await rejected(
              client,
              `UPDATE post_image_uploads SET ${column}=$1 WHERE id=$2`,
              [value, image.id],
              '23514',
              constraint,
            );
          }
          await rejected(
            client,
            'UPDATE post_image_uploads SET account_id=$1 WHERE id=$2',
            [randomUUID(), image.id],
            '23503',
            'post_image_uploads_account_id_accounts_id_fk',
          );
          await rejected(
            client,
            'DELETE FROM accounts WHERE id=$1',
            [accountId],
            '23503',
            'post_image_uploads_account_id_accounts_id_fk',
          );
          await client.query(
            "UPDATE post_image_uploads SET expires_at=created_at + interval '31 days' WHERE id=$1",
            [image.id],
          );
          assert.ok(
            (
              await client.query('SELECT expires_at FROM post_image_uploads WHERE id=$1', [
                image.id,
              ])
            ).rows[0].expires_at > image.expires_at,
          );
        },
      );

      await scenario(
        'general information preserves dates and supports clearing optional fields',
        async (accountId) => {
          await client.query(
            `INSERT INTO profiles (account_id,user_name,first_name,last_name,country,city,region,date_of_birth,about_me)
           VALUES ($1,'GeneralInfoUser','Иван','Иванов','belarus','minsk','','2000-02-29','О себе')`,
            [accountId],
          );
          const profileDb = drizzle({ client });
          for (const zone of ['Pacific/Kiritimati', 'America/Los_Angeles']) {
            await client.query("SELECT set_config('TimeZone',$1,true)", [zone]);
            const [profile] = await profileDb
              .select({
                dateOfBirth: profiles.dateOfBirth,
                country: profiles.country,
                city: profiles.city,
              })
              .from(profiles)
              .where(eq(profiles.accountId, accountId));
            assert.deepEqual(profile, {
              dateOfBirth: '2000-02-29',
              country: 'belarus',
              city: 'minsk',
            });
          }
          await rejected(
            client,
            'UPDATE profiles SET about_me=$1 WHERE account_id=$2',
            ['x'.repeat(201), accountId],
            '23514',
            'profiles_about_me_length',
          );
          await rejected(
            client,
            'UPDATE profiles SET country=NULL WHERE account_id=$1',
            [accountId],
            '23514',
            'profiles_city_requires_country',
          );
          await client.query(
            "UPDATE profiles SET country=NULL,city=NULL,date_of_birth=NULL,about_me='' WHERE account_id=$1",
            [accountId],
          );
          const [cleared] = await profileDb
            .select({
              dateOfBirth: profiles.dateOfBirth,
              country: profiles.country,
              city: profiles.city,
              aboutMe: profiles.aboutMe,
            })
            .from(profiles)
            .where(eq(profiles.accountId, accountId));
          assert.deepEqual(cleared, { dateOfBirth: null, country: null, city: null, aboutMe: '' });
        },
      );

      await scenario('public profile identifiers are unique and positive', async (accountId) => {
        const profile = await client.query(
          "INSERT INTO profiles (account_id,user_name) VALUES ($1,'ConstraintUser') RETURNING public_id",
          [accountId],
        );
        const publicId = profile.rows[0].public_id;
        assert.ok(Number.isInteger(publicId) && publicId > 0);
        const other = await client.query(
          "INSERT INTO accounts (email) VALUES ('OtherId@example.test') RETURNING id",
        );
        await rejected(
          client,
          "INSERT INTO profiles (account_id,user_name,public_id) OVERRIDING SYSTEM VALUE VALUES ($1,'DuplicateIdUser',$2)",
          [other.rows[0].id, publicId],
          '23505',
          'profiles_public_id_unique',
        );
        for (const invalidId of [0, -1])
          await rejected(
            client,
            "INSERT INTO profiles (account_id,user_name,public_id) OVERRIDING SYSTEM VALUE VALUES ($1,'InvalidIdUser',$2)",
            [other.rows[0].id, invalidId],
            '23514',
            'profiles_public_id_positive',
          );
      });

      await scenario('account email and password credentials integrity', async (accountId) => {
        for (const email of [
          'user@example.test',
          '"User@host"@Example.test',
          '"user@host"@Example.test',
        ]) {
          const inserted = await client.query(
            'INSERT INTO accounts (email) VALUES ($1) RETURNING email',
            [email],
          );
          assert.deepEqual(inserted.rows, [{ email }]);
        }
        await rejected(
          client,
          'INSERT INTO accounts (email) VALUES ($1)',
          ['User@EXAMPLE.TEST'],
          '23505',
          'accounts_email_unique',
        );
        await rejected(
          client,
          'INSERT INTO accounts (email) VALUES ($1)',
          ['"User@host"@EXAMPLE.TEST'],
          '23505',
          'accounts_email_unique',
        );
        for (const email of [
          '',
          ' ',
          '\t',
          '\n',
          ' leading@example.test',
          'trailing@example.test ',
          '\tuser@example.test',
        ]) {
          await rejected(
            client,
            'INSERT INTO accounts (email) VALUES ($1)',
            [email],
            '23514',
            'accounts_email_trimmed',
          );
        }
        for (const hash of ['', '   ', '\t\n']) {
          await rejected(
            client,
            'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
            [accountId, hash],
            '23514',
            'password_credentials_hash_nonempty',
          );
        }
        const credential = await client.query(
          'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2) RETURNING *',
          [accountId, 'opaque-password-hash'],
        );
        assert.ok(credential.rows[0].created_at instanceof Date);
        assert.deepEqual(credential.rows[0].updated_at, credential.rows[0].created_at);
        await rejected(
          client,
          'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
          [accountId, 'another-hash'],
          '23505',
          'password_credentials_pkey',
        );
        await rejected(
          client,
          "UPDATE password_credentials SET updated_at = created_at - interval '1 second' WHERE account_id = $1",
          [accountId],
          '23514',
          'password_credentials_dates',
        );
      });

      await scenario(
        'token records, session defaults and chronological constraints',
        async (accountId) => {
          const verification = await client.query(
            "INSERT INTO email_verifications (account_id,email,token_hash,expires_at) VALUES ($1,'User@example.test',$2,now() + interval '1 day') RETURNING *",
            [accountId, token],
          );
          assert.match(verification.rows[0].id, uuidPattern);
          assert.ok(verification.rows[0].created_at instanceof Date);
          assert.ok(verification.rows[0].expires_at instanceof Date);
          assert.equal(verification.rows[0].consumed_at, null);
          assert.equal(verification.rows[0].revoked_at, null);

          const session = await client.query(
            "INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2) RETURNING *, expires_at = created_at + interval '90 days' AS default_expiry",
            [accountId, token],
          );
          assert.match(session.rows[0].id, uuidPattern);
          assert.ok(session.rows[0].created_at instanceof Date);
          assert.deepEqual(session.rows[0].last_active_at, session.rows[0].created_at);
          assert.equal(session.rows[0].default_expiry, true);
          assert.equal(session.rows[0].revoked_at, null);
          await client.query('INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)', [
            accountId,
            'b'.repeat(64),
          ]);

          for (const table of ['sessions', 'email_verifications']) {
            const insert =
              table === 'sessions'
                ? 'INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)'
                : "INSERT INTO email_verifications (account_id,token_hash,email,expires_at) VALUES ($1,$2,'User@example.test',now() + interval '1 day')";
            await rejected(client, insert, [accountId, token], '23505', `${table}_token_unique`);
            for (const hash of [
              '',
              'a'.repeat(63),
              'a'.repeat(65),
              'A'.repeat(64),
              'g'.repeat(64),
            ]) {
              await rejected(client, insert, [accountId, hash], '23514', `${table}_hash_format`);
            }
          }
          for (const [column, constraint, value] of [
            ['last_active_at', 'sessions_activity', "created_at - interval '1 second'"],
            ['expires_at', 'sessions_expiry', 'last_active_at'],
            ['revoked_at', 'sessions_revoked', "created_at - interval '1 second'"],
          ]) {
            await rejected(
              client,
              `UPDATE sessions SET ${column} = ${value} WHERE account_id = $1`,
              [accountId],
              '23514',
              constraint,
            );
          }
          for (const [column, constraint, value] of [
            ['expires_at', 'email_verifications_expiry', 'created_at'],
            ['consumed_at', 'email_verifications_consumed', "created_at - interval '1 second'"],
            ['revoked_at', 'email_verifications_revoked', "created_at - interval '1 second'"],
          ]) {
            await rejected(
              client,
              `UPDATE email_verifications SET ${column} = ${value} WHERE account_id = $1`,
              [accountId],
              '23514',
              constraint,
            );
          }
          for (const email of ['', ' ', '\t\n', ' User@example.test', 'User@example.test\n']) {
            await rejected(
              client,
              'UPDATE email_verifications SET email = $1 WHERE account_id = $2',
              [email, accountId],
              '23514',
              'email_verifications_email_trimmed',
            );
          }
        },
      );

      await scenario(
        'all child records require accounts and independently restrict account deletion',
        async (accountId) => {
          const missingId = randomUUID();
          for (const [table, insert, values] of [
            [
              'password_credentials',
              'INSERT INTO password_credentials (account_id,password_hash) VALUES ($1,$2)',
              ['opaque-password-hash'],
            ],
            ['sessions', 'INSERT INTO sessions (account_id,token_hash) VALUES ($1,$2)', [token]],
            [
              'email_verifications',
              "INSERT INTO email_verifications (account_id,token_hash,email,expires_at) VALUES ($1,$2,'User@example.test',now() + interval '1 day')",
              [token],
            ],
          ] as const) {
            const constraint = `${table}_account_id_accounts_id_fk`;
            await rejected(client, insert, [missingId, ...values], '23503', constraint);
            await client.query(insert, [accountId, ...values]);
            await rejected(
              client,
              'DELETE FROM accounts WHERE id = $1',
              [accountId],
              '23503',
              constraint,
            );
            await client.query(`DELETE FROM ${table} WHERE account_id = $1`, [accountId]);
          }
          await client.query('DELETE FROM accounts WHERE id = $1', [accountId]);
        },
      );
    } finally {
      client.release();
    }
  } finally {
    try {
      await database?.end();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
      } finally {
        await admin.end();
        await rm(previousMigrations, { recursive: true, force: true });
      }
    }
  }
});
