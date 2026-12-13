import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingReadsService } from './messaging-reads.service';
import { MessagingEventsService } from './messaging-events.service';
import type { Message, MessageCursor, Page } from './messaging.types';
import { MessagingAccessService } from './messaging-access.service';
@Injectable()
export class MessagingPinsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly reads: MessagingReadsService,
    private readonly events: MessagingEventsService,
    private readonly access: MessagingAccessService,
  ) {}
  async set(actor: string, conversation: string, message: string, pinned: boolean) {
    const client = await this.database.pool.connect();
    let recipients: string[] = [];
    let changed = false;
    try {
      await client.query('BEGIN');
      const membership=await this.access.require(actor,conversation,client,'write');
      if(membership.kind==='group'&&membership.ownerId!==actor)throw new PublicHttpError(403,'GROUP_OWNER_REQUIRED','Only the group owner can pin messages');
      const {
        rows: [row],
      } = await client.query<{
        deleted_at: string | null;
      }>(
        `SELECT m.deleted_at FROM messages m JOIN conversations c ON c.id=m.conversation_id
    WHERE m.id=$1 AND m.conversation_id=$2 AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$3 AND cm.left_at IS NULL) FOR UPDATE OF m`,
        [message, conversation, actor],
      );
      const hidden = await client.query(
        'SELECT 1 FROM message_hides WHERE message_id=$1 AND account_id=$2',
        [message, actor],
      );
      if (!row || row.deleted_at || hidden.rows.length)
        throw new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
      recipients = membership.accountIds;
      const update = pinned
        ? await client.query(
            'INSERT INTO conversation_message_pins(message_id,conversation_id,pinned_by) VALUES($1,$2,$3) ON CONFLICT(message_id) DO NOTHING',
            [message, conversation, actor],
          )
        : await client.query('DELETE FROM conversation_message_pins WHERE message_id=$1', [
            message,
          ]);
      changed = !!update.rowCount;
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    if (changed) this.events.changed(recipients, conversation);
    return { messageId: message, isPinned: pinned };
  }
  async list(actor: string, conversation: string, cursor?: MessageCursor): Promise<Page<Message>> {
    await this.reads.one(actor, conversation);
    const { rows } = await this.database.pool.query<{ id: string; position: string }>(
      `SELECT pin.message_id AS id,to_char(pin.pinned_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position
   FROM conversation_message_pins pin JOIN messages m ON m.id=pin.message_id WHERE pin.conversation_id=$1 AND m.conversation_id=$1 AND m.deleted_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2)
   ${cursor ? 'AND (pin.pinned_at,pin.message_id)<($3::timestamptz,$4::uuid)' : ''}
   ORDER BY pin.pinned_at DESC,pin.message_id DESC LIMIT 21`,
      cursor ? [conversation, actor, cursor.position, cursor.id] : [conversation, actor],
    );
    const selected = rows.slice(0, 20),
      messages = await this.reads.visibleMessages(
        actor,
        conversation,
        selected.map((row) => row.id),
      ),
      byId = new Map(messages.map((message) => [message.id, message]));
    const last = selected.at(-1);
    return {
      items: selected.flatMap((row) => {
        const message = byId.get(row.id);
        return message ? [message] : [];
      }),
      nextCursor:
        rows.length > 20 && last ? `pins:${conversation}|${last.position}|${last.id}` : null,
    };
  }
}
