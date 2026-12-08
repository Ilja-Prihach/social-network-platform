import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import type { Conversation, Message, MessageCursor, Page } from './messaging.types';

interface ConversationRow {
  id: string;
  profileId: number;
  userName: string;
  avatarId: string | null;
  createdAt: string;
  position: string;
  lastId: string | null;
  lastText: string | null;
  lastDeletedAt: string | null;
  lastCreatedAt: string | null;
  lastOwn: boolean;
  unreadCount: number;
}

// Text timestamps retain PostgreSQL microseconds; converting cursor fields to Date would lose them.
const conversationSelect = `SELECT c.id, p.public_id AS "profileId", p.user_name AS "userName",
  p.avatar_upload_id AS "avatarId",
  to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
  to_char(COALESCE(last.created_at,c.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position,
  (SELECT count(*)::int FROM message_receipts r JOIN messages um ON um.id=r.message_id WHERE um.conversation_id=c.id AND r.recipient_id=$1 AND r.read_at IS NULL AND um.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=um.id AND h.account_id=$1)) AS "unreadCount",
  to_char(last.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastDeletedAt",
  last.id AS "lastId", last.text AS "lastText", last.author_id=$1 AS "lastOwn",
  to_char(last.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastCreatedAt"
  FROM direct_conversations c
  JOIN profiles p ON p.account_id=CASE WHEN c.first_account_id=$1 THEN c.second_account_id ELSE c.first_account_id END
  LEFT JOIN LATERAL (SELECT id,text,author_id,created_at,deleted_at FROM messages lm
    WHERE conversation_id=c.id AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=lm.id AND h.account_id=$1) ORDER BY created_at DESC,id DESC LIMIT 1) last ON true
  WHERE (c.first_account_id=$1 OR c.second_account_id=$1)`;

function conversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    unreadCount: row.unreadCount,
    peer: {
      profileId: row.profileId,
      userName: row.userName,
      avatarUrl: row.avatarId ? profileAvatarUrl(row.avatarId) : null,
    },
    createdAt: row.createdAt,
    lastMessage: row.lastId
      ? {
          id: row.lastId,
          text: row.lastText,
          deletedAt: row.lastDeletedAt,
          createdAt: row.lastCreatedAt!,
          isOwn: row.lastOwn,
        }
      : null,
  };
}

@Injectable()
export class MessagingReadsService {
  constructor(private readonly database: DatabaseService) {}

  async sent(actorId: string, conversationId: string, messageId: string): Promise<Message> {
    const { rows } = await this.database.pool.query<Message>(
      `SELECT m.id,m.conversation_id AS "conversationId",p.public_id AS "authorProfileId",
       m.client_message_id AS "clientMessageId",m.text,m.version,
       to_char(m.edited_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "editedAt",
       to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deletedAt",
       to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
       to_char(r.delivered_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deliveredAt",
       to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "readAt"
       FROM messages m JOIN profiles p ON p.account_id=m.author_id
       LEFT JOIN message_receipts r ON r.message_id=m.id
       WHERE m.author_id=$1 AND m.conversation_id=$2 AND m.id=$3 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)`,
      [actorId, conversationId, messageId],
    );
    if (!rows[0])
      throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    return rows[0];
  }

  async unread(actorId: string): Promise<{ count: number }> {
    const { rows } = await this.database.pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM message_receipts r JOIN messages m ON m.id=r.message_id WHERE r.recipient_id=$1 AND r.read_at IS NULL AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)',
      [actorId],
    );
    return rows[0];
  }

  async undelivered(actorId: string): Promise<Page<Message>> {
    const { rows } = await this.database.pool.query<Message>(
      `SELECT m.id,m.conversation_id AS "conversationId",p.public_id AS "authorProfileId",
       m.client_message_id AS "clientMessageId",m.text,m.version,
       to_char(m.edited_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "editedAt",
       to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deletedAt",
       to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
       NULL AS "deliveredAt", to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "readAt"
       FROM message_receipts r JOIN messages m ON m.id=r.message_id JOIN profiles p ON p.account_id=m.author_id
       WHERE r.recipient_id=$1 AND r.delivered_at IS NULL AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1) ORDER BY m.created_at,m.id LIMIT 30`,
      [actorId],
    );
    return { items: rows, nextCursor: null };
  }

  async one(actorId: string, id: string): Promise<Conversation> {
    const { rows } = await this.database.pool.query<ConversationRow>(
      conversationSelect + ' AND c.id=$2',
      [actorId, id],
    );
    if (!rows[0])
      throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    return conversation(rows[0]);
  }

  async list(actorId: string, cursor?: MessageCursor): Promise<Page<Conversation>> {
    const boundary = cursor
      ? ' AND (COALESCE(last.created_at,c.created_at),c.created_at,c.id)<($2::timestamptz,$3::timestamptz,$4::uuid)'
      : '';
    const values = cursor ? [actorId, cursor.position, cursor.createdAt, cursor.id] : [actorId];
    const { rows } = await this.database.pool.query<ConversationRow>(
      conversationSelect +
        boundary +
        ' ORDER BY COALESCE(last.created_at,c.created_at) DESC,c.created_at DESC,c.id DESC LIMIT 21',
      values,
    );
    const page = rows.slice(0, 20);
    const last = page.at(-1);
    return {
      items: page.map(conversation),
      nextCursor:
        rows.length > 20 && last ? `list|${last.position}|${last.createdAt}|${last.id}` : null,
    };
  }

  async history(actorId: string, id: string, cursor?: MessageCursor): Promise<Page<Message>> {
    await this.one(actorId, id);
    const boundary = cursor ? ' AND (m.created_at,m.id)<($3::timestamptz,$4::uuid)' : '';
    const { rows } = await this.database.pool.query<Message>(
      `SELECT m.id,m.conversation_id AS "conversationId",
      p.public_id AS "authorProfileId",m.client_message_id AS "clientMessageId",m.text,m.version,
       to_char(m.edited_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "editedAt",
       to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deletedAt",
      to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
      to_char(r.delivered_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deliveredAt",
      to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "readAt"
      FROM messages m JOIN profiles p ON p.account_id=m.author_id
      LEFT JOIN message_receipts r ON r.message_id=m.id
      WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2)${boundary} ORDER BY m.created_at DESC,m.id DESC LIMIT 31`,
      cursor ? [id, actorId, cursor.position, cursor.id] : [id, actorId],
    );
    const page = rows.slice(0, 30),
      last = page.at(-1);
    return {
      items: page,
      nextCursor: rows.length > 30 && last ? `${id}|${last.createdAt}|${last.id}` : null,
    };
  }
}
