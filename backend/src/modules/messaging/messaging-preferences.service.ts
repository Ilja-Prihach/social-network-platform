import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingReadsService } from './messaging-reads.service';
import { MessagingEventsService } from './messaging-events.service';
import { preferencePatch } from './messaging-preferences.validation';

@Injectable()
export class MessagingPreferencesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly reads: MessagingReadsService,
    private readonly events: MessagingEventsService,
  ) {}
  async update(actor: string, id: string, body: unknown) {
    const fields = preferencePatch(body);
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [actor]);
      const member = await client.query(
        'SELECT 1 FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=$1 AND cm.account_id=$2 AND cm.left_at IS NULL AND c.deleted_at IS NULL',
        [id, actor],
      );
      if (!member.rows.length)
        throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      await client.query(
        'INSERT INTO conversation_preferences(account_id,conversation_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [actor, id],
      );
      if (fields.hidden !== undefined)
        await client.query(
          'UPDATE conversation_preferences SET hidden_at=CASE WHEN $3 THEN COALESCE(hidden_at,clock_timestamp()) ELSE NULL END WHERE account_id=$1 AND conversation_id=$2',
          [actor, id, fields.hidden],
        );
      if (fields.mute !== undefined) {
        const mute = fields.mute;
        await client.query(
          `UPDATE conversation_preferences SET muted_forever=$3,mute_until=CASE WHEN $4::int IS NOT NULL THEN clock_timestamp()+$4*interval '1 second' ELSE $5::timestamptz END WHERE account_id=$1 AND conversation_id=$2`,
          [
            actor,
            id,
            mute === 'forever',
            mute && typeof mute === 'object' && 'seconds' in mute ? mute.seconds : null,
            mute && typeof mute === 'object' && 'until' in mute ? mute.until : null,
          ],
        );
      }
      if (fields.pinned !== undefined) {
        if (fields.pinned) {
          const count = await client.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM conversation_preferences WHERE account_id=$1 AND pinned_at IS NOT NULL AND conversation_id<>$2 AND EXISTS(SELECT 1 FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=conversation_preferences.conversation_id AND c.deleted_at IS NULL AND cm.account_id=$1 AND cm.left_at IS NULL)',
            [actor, id],
          );
          if (count.rows[0].count >= 3)
            throw new PublicHttpError(409, 'CHAT_PIN_LIMIT', 'You can pin up to three chats');
        }
        await client.query(
          'UPDATE conversation_preferences SET pinned_at=CASE WHEN $3 THEN COALESCE(pinned_at,clock_timestamp()) ELSE NULL END WHERE account_id=$1 AND conversation_id=$2',
          [actor, id, fields.pinned],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    this.events.changed([actor], id);
    return this.reads.one(actor, id);
  }
}
