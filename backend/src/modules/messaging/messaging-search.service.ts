import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { searchQuery } from './messaging-search.validation';

export interface SearchHit {
  messageId: string;
  conversationId: string;
  authorProfileId: number;
  author:{profileId:number;userName:string;avatarUrl:string|null};
  conversation: {kind:'direct';peer:{profileId:number;userName:string;avatarUrl:string|null}} | {kind:'group';group:{title:string;avatarUrl:string|null}};
  text: string;
  createdAt: string;
}

interface SearchRow extends Omit<SearchHit, 'conversation'|'author'> {
  authorName:string;authorAvatarId:string|null;
  kind:'direct'|'group';title:string|null;groupAvatarId:string|null;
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
          'SELECT c.id FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=$1 AND cm.account_id=$2 AND cm.left_at IS NULL AND c.deleted_at IS NULL',
          [conversationId, actorId],
        );
        if (!membership.rowCount)
          throw new PublicHttpError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
      }
      const { rows } = await client.query<SearchRow>(
        `SELECT m.id AS "messageId",m.conversation_id AS "conversationId",
          author.public_id AS "authorProfileId",author.user_name AS "authorName",author.avatar_upload_id AS "authorAvatarId",m.text,c.kind,c.title,c.avatar_upload_id AS "groupAvatarId",
          to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
          peer.public_id AS "peerProfileId",peer.user_name AS "peerName",peer.avatar_upload_id AS "peerAvatarId"
        FROM messages m
        JOIN conversations c ON c.id=m.conversation_id
        JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.account_id=$1 AND cm.left_at IS NULL
        LEFT JOIN direct_conversations dc ON dc.id=c.id
        JOIN profiles author ON author.account_id=m.author_id
        LEFT JOIN profiles peer ON peer.account_id=CASE WHEN dc.first_account_id=$1 THEN dc.second_account_id ELSE dc.first_account_id END
        WHERE c.deleted_at IS NULL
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
      const items = rows.slice(0, 20).map(({ peerProfileId, peerName, peerAvatarId,kind,title,groupAvatarId,authorName,authorAvatarId, ...message }) => ({
        ...message,
        author:{profileId:message.authorProfileId,userName:authorName,avatarUrl:authorAvatarId?profileAvatarUrl(authorAvatarId):null},
        conversation: kind==='direct'?{kind:'direct' as const,peer:{profileId:peerProfileId,userName:peerName,avatarUrl:peerAvatarId?profileAvatarUrl(peerAvatarId):null}}:{kind:'group' as const,group:{title:title!,avatarUrl:groupAvatarId?`/api/v1/messaging/conversations/${message.conversationId}/avatar`:null}},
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
