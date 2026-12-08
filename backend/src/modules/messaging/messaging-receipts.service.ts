import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { MessagingEventsService } from './messaging-events.service';
import { messagingId, receiptIds } from './messaging.validation';

const missing = () => new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');

@Injectable()
export class MessagingReceiptsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notificationEvents: NotificationEventsService,
    private readonly events: MessagingEventsService,
  ) {}

  async peer(actorId: string, conversationId: string): Promise<{ accountId: string; profileId: number }> {
    messagingId(conversationId);
    const { rows } = await this.database.pool.query<{ accountId: string; profileId: number }>(
      `SELECT p.account_id AS "accountId",p.public_id AS "profileId" FROM direct_conversations c
       JOIN profiles p ON p.account_id=CASE WHEN c.first_account_id=$1 THEN c.second_account_id ELSE c.first_account_id END
       JOIN accounts a ON a.id=p.account_id
       WHERE c.id=$2 AND $1 IN(c.first_account_id,c.second_account_id)
       AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`, [actorId, conversationId]);
    if (!rows[0]) throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    return rows[0];
  }

  async receive(actorId: string, ids: string[], read: boolean): Promise<void> {
    const validated = receiptIds(ids);
    const client = await this.database.pool.connect();
    let changed: { authorId: string; conversationId: string }[] = [];
    let notices = false;
    try {
      await client.query('BEGIN');
      // Lock the entire authorized batch before touching any row. Foreign, own and absent IDs share a failure.
      const { rows } = await client.query<{ messageId: string; authorId: string; conversationId: string }>(
        `SELECT r.message_id AS "messageId",m.author_id AS "authorId",m.conversation_id AS "conversationId"
         FROM message_receipts r JOIN messages m ON m.id=r.message_id
         WHERE r.recipient_id=$1 AND r.message_id=ANY($2::uuid[]) AND m.author_id<>$1
         ORDER BY r.message_id FOR UPDATE OF r`, [actorId, validated]);
      if (rows.length !== validated.length) throw missing();
      const updated = await client.query<{ message_id: string }>(
        `UPDATE message_receipts SET delivered_at=COALESCE(delivered_at,clock_timestamp()),
         read_at=${read ? 'COALESCE(read_at,GREATEST(delivered_at,clock_timestamp()))' : 'read_at'}
         WHERE recipient_id=$1 AND message_id=ANY($2::uuid[]) AND ${read ? 'read_at' : 'delivered_at'} IS NULL
         RETURNING message_id`, [actorId, validated]);
      const updatedIds = new Set(updated.rows.map(row => row.message_id));
      changed = rows.filter(row => updatedIds.has(row.messageId));
      if (read) {
        const result = await client.query(`UPDATE notifications SET read_at=GREATEST(created_at,clock_timestamp())
          WHERE kind='message' AND recipient_id=$1 AND message_id=ANY($2::uuid[]) AND read_at IS NULL`, [actorId, validated]);
        notices = Boolean(result.rowCount);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    if (notices) this.notificationEvents.changed(actorId);
    for (const conversationId of new Set(changed.map(row => row.conversationId))) {
      this.events.changed([actorId, ...new Set(changed.filter(row => row.conversationId === conversationId).map(row => row.authorId))], conversationId);
    }
  }
}
