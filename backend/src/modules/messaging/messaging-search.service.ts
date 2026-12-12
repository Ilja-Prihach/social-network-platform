import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { searchQuery } from './messaging-search.validation';

export interface SearchHit {
  messageId: string;
  conversationId: string;
  authorProfileId: number;
  peer: { profileId: number; userName: string; avatarUrl: string | null };
  text: string;
  createdAt: string;
}

interface SearchRow extends Omit<SearchHit, 'peer'> {
  peerProfileId: number;
  peerName: string;
  peerAvatarId: string | null;
}

@Injectable()
export class MessagingSearchService {
  constructor(private readonly database: DatabaseService) {}

  async search(actorId: string, query: Record<string, unknown>): Promise<{
    items: SearchHit[];
    nextCursor: string | null;
  }> {
    const { conversationId, scope, after, pattern } = searchQuery(actorId, query);
    const client = await this.database.pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '1500ms'");
      if (conversationId) {
        const membership = await client.query(
          'SELECT id FROM direct_conversations WHERE id=$1 AND (first_account_id=$2 OR second_account_id=$2)',
          [conversationId, actorId],
        );
        if (!membership.rowCount)
          throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      }
      const { rows } = await client.query<SearchRow>(
        `SELECT m.id AS "messageId",m.conversation_id AS "conversationId",
          author.public_id AS "authorProfileId",m.text,
          to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
          peer.public_id AS "peerProfileId",peer.user_name AS "peerName",peer.avatar_upload_id AS "peerAvatarId"
        FROM messages m
        JOIN direct_conversations c ON c.id=m.conversation_id
        JOIN profiles author ON author.account_id=m.author_id
        JOIN profiles peer ON peer.account_id=CASE WHEN c.first_account_id=$1 THEN c.second_account_id ELSE c.first_account_id END
        WHERE (c.first_account_id=$1 OR c.second_account_id=$1)
          AND m.deleted_at IS NULL
          AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)
          AND ($3::uuid IS NULL OR c.id=$3)
          AND ($3::uuid IS NOT NULL OR NOT EXISTS(
            SELECT 1 FROM conversation_preferences cp WHERE cp.account_id=$1 AND cp.conversation_id=c.id AND cp.hidden_at IS NOT NULL))
          AND m.text ILIKE $2 ESCAPE '!'
          ${after ? 'AND (m.created_at,m.id)<($4::timestamptz,$5::uuid)' : ''}
        ORDER BY m.created_at DESC,m.id DESC LIMIT 21`,
        [actorId, pattern, conversationId ?? null, ...(after ? [after.position, after.id] : [])],
      );
      await client.query('COMMIT');
      const items = rows.slice(0, 20).map(({ peerProfileId, peerName, peerAvatarId, ...message }) => ({
        ...message,
        peer: { profileId: peerProfileId, userName: peerName, avatarUrl: peerAvatarId ? profileAvatarUrl(peerAvatarId) : null },
      }));
      const last = items.at(-1);
      return {
        items,
        nextCursor: rows.length > 20 && last ? `${scope}|${last.createdAt}|${last.messageId}` : null,
      };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      if (error && typeof error === 'object' && 'code' in error && error.code === '57014')
        throw new PublicHttpError(503, 'MESSAGE_SEARCH_UNAVAILABLE', 'Message search is temporarily unavailable');
      throw error;
    } finally {
      client.release(discard);
    }
  }
}
