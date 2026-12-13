import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';

export interface ConversationAccess {
  id: string;
  kind: 'direct' | 'group';
  ownerId: string | null;
  title: string | null;
  version: number;
  avatarUploadId: string | null;
  accountIds: string[];
}
export const missingConversation = () => new PublicHttpError(404,'CONVERSATION_NOT_FOUND','Conversation not found');

@Injectable()
export class MessagingAccessService {
  constructor(private readonly database: DatabaseService) {}

  async require(actor: string, id: string, client?: PoolClient, mode: 'view'|'write'|'owner' = 'view'): Promise<ConversationAccess> {
    const connection = client ?? this.database.pool;
    const { rows } = await connection.query<Omit<ConversationAccess,'accountIds'>>(`
      SELECT c.id,c.kind,c.title,c.owner_account_id AS "ownerId",c.version,c.avatar_upload_id AS "avatarUploadId"
      FROM conversations c WHERE c.id=$1 AND c.deleted_at IS NULL AND EXISTS(
        SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$2 AND cm.left_at IS NULL)
      ${client ? mode === 'owner' ? 'FOR UPDATE OF c' : 'FOR SHARE OF c' : ''}`, [id,actor]);
    const conversation = rows[0];
    if (!conversation) throw missingConversation();
    // Recheck after a lock wait: the statement's original snapshot may precede removal.
    const membership = await connection.query('SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND account_id=$2 AND left_at IS NULL',[id,actor]);
    if (!membership.rowCount) throw missingConversation();
    if (mode === 'owner' && (conversation.kind !== 'group' || conversation.ownerId !== actor))
      throw new PublicHttpError(403,'GROUP_OWNER_REQUIRED','Only the group owner can do this');
    const members = await connection.query<{account_id:string}>('SELECT account_id FROM conversation_members WHERE conversation_id=$1 AND left_at IS NULL ORDER BY account_id',[id]);
    return {...conversation,accountIds:members.rows.map(row=>row.account_id)};
  }
}
