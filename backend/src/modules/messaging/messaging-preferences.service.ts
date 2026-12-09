import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingReadsService } from './messaging-reads.service';
import { MessagingEventsService } from './messaging-events.service';
import { messageFields } from './messaging.validation';

@Injectable()
export class MessagingPreferencesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly reads: MessagingReadsService,
    private readonly events: MessagingEventsService,
  ) {}
  async update(actor: string, id: string, body: unknown) {
    const fields = messageFields(body, [], ['hidden']);
    if (!Object.keys(fields).length || typeof fields.hidden !== 'boolean')
      throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the chat settings');
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [actor]);
      const member = await client.query(
        'SELECT 1 FROM direct_conversations WHERE id=$1 AND (first_account_id=$2 OR second_account_id=$2)',
        [id, actor],
      );
      if (!member.rows.length)
        throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      await client.query(
        `INSERT INTO conversation_preferences(account_id,conversation_id,hidden_at) VALUES($1,$2,CASE WHEN $3 THEN clock_timestamp() ELSE NULL END)
        ON CONFLICT(account_id,conversation_id) DO UPDATE SET hidden_at=CASE WHEN $3 THEN COALESCE(conversation_preferences.hidden_at,clock_timestamp()) ELSE NULL END`,
        [actor, id, fields.hidden],
      );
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
