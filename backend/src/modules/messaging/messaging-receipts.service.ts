import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { MessagingEventsService } from './messaging-events.service';
import { messagingId, receiptIds } from './messaging.validation';
import { MessagingAccessService } from './messaging-access.service';

const missing = () => new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');

@Injectable()
export class MessagingReceiptsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notificationEvents: NotificationEventsService,
    private readonly events: MessagingEventsService,
    private readonly access: MessagingAccessService,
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

  async peers(actorId:string,conversationId:string):Promise<{accountId:string;profileId:number}[]> {
    await this.access.require(actorId,conversationId);
    const {rows}=await this.database.pool.query<{accountId:string;profileId:number}>(`SELECT cm.account_id AS "accountId",p.public_id AS "profileId" FROM conversation_members cm JOIN profiles p ON p.account_id=cm.account_id JOIN accounts a ON a.id=cm.account_id
      JOIN conversations c ON c.id=cm.conversation_id WHERE cm.conversation_id=$1 AND cm.account_id<>$2 AND cm.left_at IS NULL AND c.deleted_at IS NULL AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM conversation_members self WHERE self.conversation_id=c.id AND self.account_id=$2 AND self.left_at IS NULL)`,[conversationId,actorId]);
    return rows;
  }
  async receive(actorId:string,ids:string[],read:boolean):Promise<void>{
    const validated=receiptIds(ids),client=await this.database.pool.connect();
    const recipients=new Map<string,string[]>();let notices=false;
    try{
      await client.query('BEGIN');
      const {rows}=await client.query<{id:string;conversation_id:string;author_id:string}>('SELECT id,conversation_id,author_id FROM messages WHERE id=ANY($1::uuid[]) ORDER BY conversation_id,id',[validated]);
      if(rows.length!==validated.length||rows.some(row=>row.author_id===actorId))throw missing();
      for(const conversation of [...new Set(rows.map(row=>row.conversation_id))].sort()){
        const scope=await this.access.require(actorId,conversation,client,'write');
        if(scope.kind==='direct'){
          const count=await client.query('SELECT message_id FROM message_receipts WHERE recipient_id=$1 AND message_id=ANY($2::uuid[])',[actorId,rows.filter(row=>row.conversation_id===conversation).map(row=>row.id)]);
          if(count.rowCount!==rows.filter(row=>row.conversation_id===conversation).length)throw missing();
        }
        recipients.set(conversation,scope.accountIds);
      }
      // A direct recipient may acknowledge an already delivered message after hide/delete.
      // This delivery-only compatibility exception never bypasses membership or creates a read.
      const locked=await client.query<{id:string}>(`SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id
        WHERE m.id=ANY($2::uuid[]) AND ((c.kind='direct' AND NOT $3::boolean) OR (m.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)))
        ORDER BY m.id FOR SHARE OF m`,[actorId,validated,read]);
      if(locked.rowCount!==validated.length)throw missing();
      const updated=await client.query<{message_id:string}>(`INSERT INTO message_receipts(message_id,recipient_id,delivered_at,read_at)
        SELECT unnest($2::uuid[]),$1,clock_timestamp(),${read?'clock_timestamp()':'NULL'}
        ON CONFLICT(message_id,recipient_id) DO UPDATE SET delivered_at=COALESCE(message_receipts.delivered_at,EXCLUDED.delivered_at),
        read_at=${read?'COALESCE(message_receipts.read_at,GREATEST(COALESCE(message_receipts.delivered_at,EXCLUDED.delivered_at),EXCLUDED.read_at))':'message_receipts.read_at'} WHERE message_receipts.delivered_at IS NULL${read?' OR message_receipts.read_at IS NULL':''} RETURNING message_id`,[actorId,validated]);
      if(read){const changed=await client.query("UPDATE notifications SET read_at=GREATEST(created_at,clock_timestamp()) WHERE kind='message' AND recipient_id=$1 AND message_id=ANY($2::uuid[]) AND read_at IS NULL",[actorId,validated]);notices=!!changed.rowCount;}
      await client.query('COMMIT');
      const changed=new Set(updated.rows.map(row=>row.message_id));
      for(const conversation of new Set(rows.filter(row=>changed.has(row.id)).map(row=>row.conversation_id)))this.events.changed(recipients.get(conversation)??[],conversation);
    }catch(error){await client.query('ROLLBACK');if(error instanceof PublicHttpError&&error.getStatus()===404)throw missing();throw error;}finally{client.release();}
    if(notices)this.notificationEvents.changed(actorId);
  }
}
