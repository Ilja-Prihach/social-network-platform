import type { PushConfig } from '../../config/push-config';
import { PUSH_CONFIG } from '../push/push-http-access';
import { pushEnqueueSql } from '../push/push-enqueue';
import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, sql, inArray } from 'drizzle-orm';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  directConversations,
  conversations,
  conversationMembers,
  messages,
  messageUploads,
  messageAttachments,
  messageReceipts,
  notifications,
  profiles,
} from '../../infrastructure/database/schema';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { MessagingEventsService } from './messaging-events.service';
import { MessagingAccessService } from './messaging-access.service';
import { messageText,messageAttachmentIds } from './messaging.validation';

@Injectable()
export class MessagingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly notificationEvents: NotificationEventsService,
    private readonly events: MessagingEventsService,
    private readonly access: MessagingAccessService,
    @Optional() @Inject(PUSH_CONFIG) private readonly pushConfig: PushConfig | null = null,
  ) {}

  // Internal account IDs come from the authenticated HTTP boundary, never from request bodies.
  async getOrCreate(actorId: string, peerId: string) {
    if (actorId === peerId)
      throw new PublicHttpError(400, 'INVALID_RECIPIENT', 'Select another user');
    const [firstAccountId, secondAccountId] = [actorId, peerId].sort();
    return this.database.db.transaction(async (tx) => {
      const id=randomUUID();
      await tx.insert(conversations).values({id,kind:'direct'});
      const [created] = await tx
        .insert(directConversations)
        .values({ id, firstAccountId, secondAccountId })
        .onConflictDoNothing({
          target: [directConversations.firstAccountId, directConversations.secondAccountId],
        })
        .returning();
      if (created) {
        await tx.insert(conversationMembers).values([firstAccountId,secondAccountId].map(accountId=>({conversationId:id,accountId})));
        return created;
      }
      await tx.delete(conversations).where(eq(conversations.id,id));
      const [existing] = await tx
        .select()
        .from(directConversations)
        .where(
          and(
            eq(directConversations.firstAccountId, firstAccountId),
            eq(directConversations.secondAccountId, secondAccountId),
          ),
        );
      if (!existing) throw new Error('Conversation conflict without a canonical row');
      return existing;
    });
  }

  async append(actorId: string, conversationId: string, clientMessageId: string, text: string, replyToId?:string, attachmentInputs:string[]=[]) {
    const attachmentIds=messageAttachmentIds(attachmentInputs);
    messageText(text,attachmentIds.length>0);
    const result = await this.database.db.transaction(async (tx) => {
      const locked=await tx.execute(sql`SELECT c.id FROM conversations c WHERE c.id=${conversationId} AND c.deleted_at IS NULL
        AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=${actorId} AND cm.left_at IS NULL) FOR SHARE OF c`);
      const current=await tx.execute(sql`SELECT 1 FROM conversation_members WHERE conversation_id=${conversationId} AND account_id=${actorId} AND left_at IS NULL`);
      if(!locked.rows.length||!current.rows.length)throw new PublicHttpError(404,'CONVERSATION_NOT_FOUND','Conversation not found');
      const [known]=await tx.select().from(messages).where(and(eq(messages.authorId,actorId),eq(messages.clientMessageId,clientMessageId)));
      if(known){
        this.assertAttempt(known,conversationId,text,replyToId,attachmentIds);
        return {message:known,notified:[],recipients:[],changed:false};
      }
      if(attachmentIds.length){
        const locked=await tx.execute(sql`SELECT id,owner_id,conversation_id,ready,claimed_at,expires_at FROM message_uploads WHERE ${inArray(messageUploads.id,attachmentIds)} AND owner_id=${actorId} AND conversation_id=${conversationId} ORDER BY id FOR UPDATE`);
        // Another identical send can commit while this transaction waits for the upload locks.
        const [canonical]=await tx.select().from(messages).where(and(eq(messages.authorId,actorId),eq(messages.clientMessageId,clientMessageId)));
        if(canonical){this.assertAttempt(canonical,conversationId,text,replyToId,attachmentIds);return {message:canonical,notified:[],recipients:[],changed:false};}
        const uploads=locked.rows as {id:string;ready:boolean;claimed_at:Date|string|null;expires_at:Date|string}[];
        if(uploads.length!==attachmentIds.length||uploads.some(upload=>{const expiry=typeof upload.expires_at==='string'?Date.parse(upload.expires_at):upload.expires_at.getTime();return !upload.ready||upload.claimed_at||!Number.isFinite(expiry)||expiry<=Date.now();}))throw new PublicHttpError(404,'ATTACHMENT_NOT_FOUND','A ready attachment is not available');
      }
      if(replyToId){
        const source=await tx.execute(sql`SELECT m.id FROM messages m WHERE m.id=${replyToId} AND m.conversation_id=${conversationId} AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=${actorId}) FOR SHARE OF m`);
        if(!source.rows.length)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
        const hidden=await tx.execute(sql`SELECT 1 FROM message_hides WHERE message_id=${replyToId} AND account_id=${actorId}`);
        if(hidden.rows.length)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
      }
      const [created] = await tx
        .insert(messages)
        .values({
          conversationId,
          authorId: actorId,
          clientMessageId,
          replyToId:replyToId??null,
          text,
          createdAt:sql`clock_timestamp()`,
          originalTextHash: createHash('sha256').update(text).digest('hex'),
          originalAttachmentsHash:createHash('sha256').update(attachmentIds.join(',')).digest('hex'),
        })
        .onConflictDoNothing({ target: [messages.authorId, messages.clientMessageId] })
        .returning();
      if (created) {
        if(attachmentIds.length){
          await tx.insert(messageAttachments).values(attachmentIds.map((uploadId,position)=>({messageId:created.id,uploadId,position})));
          await tx.update(messageUploads).set({claimedAt:new Date()}).where(inArray(messageUploads.id,attachmentIds));
        }
        const audience=await tx.execute(sql`SELECT cm.account_id FROM conversation_members cm JOIN accounts a ON a.id=cm.account_id WHERE cm.conversation_id=${conversationId} AND cm.left_at IS NULL AND cm.account_id<>${actorId} AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL ORDER BY cm.account_id`);
        const recipients=(audience.rows as {account_id:string}[]).map(row=>row.account_id);
        const [profile]=await tx.select({userName:profiles.userName}).from(profiles).where(eq(profiles.accountId,actorId));
        if(!profile)throw new Error('Message author profile is missing');
        const notified:{recipientId:string;noticeId:number}[]=[];
        for(const recipientId of recipients){
          await tx.insert(messageReceipts).values({messageId:created.id,recipientId});
          await tx.execute(sql`SELECT id FROM accounts WHERE id=${recipientId} FOR NO KEY UPDATE`);
          const suppressed=await tx.execute(sql`SELECT 1 FROM conversation_preferences WHERE account_id=${recipientId} AND conversation_id=${conversationId} AND (hidden_at IS NOT NULL OR muted_forever OR mute_until>clock_timestamp())`);
          if(suppressed.rows.length)continue;
          const [notice]=await tx.insert(notifications).values({kind:'message',actorId,recipientId,actorName:profile.userName,messageId:created.id}).returning({id:notifications.id});
          if(this.pushConfig)await tx.execute(pushEnqueueSql(notice.id));
          notified.push({recipientId,noticeId:notice.id});
        }
        return {message:created,notified,recipients,changed:true};
      }
      const [previous] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.authorId, actorId), eq(messages.clientMessageId, clientMessageId)));
      if (!previous) throw new Error('Message conflict without a canonical row');
      this.assertAttempt(previous,conversationId,text,replyToId,attachmentIds);
      return { message: previous, notified: [], recipients: [],changed:false };
    });
    for(const notice of result.notified)this.notificationEvents.changed(notice.recipientId,notice.noticeId);
    if(result.changed)this.events.changed([actorId,...result.recipients],conversationId);
    return result.message;
  }

  private assertAttempt(previous:typeof messages.$inferSelect,conversationId:string,text:string,replyToId?:string,attachmentIds:string[]=[]){
    if(previous.originalAttachmentsHash!==createHash('sha256').update(attachmentIds.join(',')).digest('hex')||previous.conversationId!==conversationId||previous.originalTextHash!==createHash('sha256').update(text).digest('hex')||(previous.replyToId??null)!==(replyToId??null)||previous.forwardSourceId!==null)
      throw new PublicHttpError(409,'MESSAGE_ATTEMPT_CONFLICT','Retry the original message');
  }

  async edit(
    actorId: string,
    conversationId: string,
    messageId: string,
    text: string,
    expectedVersion: number,
  ): Promise<void> {
    messageText(text,true);
    await this.change(actorId, conversationId, messageId, { kind: 'edit', text, expectedVersion });
  }

  async remove(
    actorId: string,
    conversationId: string,
    messageId: string,
    scope: 'self' | 'everyone',
  ): Promise<void> {
    await this.change(actorId, conversationId, messageId, { kind: scope });
  }

  private async change(
    actorId: string,
    conversationId: string,
    messageId: string,
    action: { kind: 'edit'; text: string; expectedVersion: number } | { kind: 'self' | 'everyone' },
  ): Promise<void> {
    const client = await this.database.pool.connect();
    let changed = false;
    let noticeRecipients: string[] = [];
    let recipients: string[] = [];
    const missing = () => new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
    try {
      await client.query('BEGIN');
      const group=await this.access.require(actorId,conversationId,client,'write');
      const {
        rows: [row],
      } = await client.query<{
        author_id: string;
        text: string | null;
        deleted_at: Date | null;
        version: number;
        owner_account_id: string|null;
        hidden: boolean;
      }>(
        `SELECT m.author_id,m.text,m.deleted_at,m.version,c.owner_account_id,
        EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1) AS hidden
        FROM messages m JOIN conversations c ON c.id=m.conversation_id
        WHERE m.id=$3 AND c.id=$2 AND c.deleted_at IS NULL FOR UPDATE OF m`,
        [actorId, conversationId, messageId],
      );
      if (!row) throw missing();
      // A hide can commit while this request waits for the message lock.
      const {rows:[visibility]}=await client.query<{hidden:boolean}>('SELECT EXISTS(SELECT 1 FROM message_hides WHERE message_id=$1 AND account_id=$2) AS hidden',[messageId,actorId]);
      row.hidden=visibility.hidden;
      recipients = action.kind === 'self' ? [actorId] : group.accountIds;
      if (action.kind === 'edit') {
        if (row.author_id !== actorId || row.hidden || row.deleted_at) throw missing();
        if(!action.text.trim()){
          const media=await client.query('SELECT 1 FROM message_attachments a JOIN message_uploads u ON u.id=a.upload_id WHERE a.message_id=$1 AND u.ready LIMIT 1',[messageId]);
          messageText(action.text,media.rows.length>0);
        }
        if (row.version !== action.expectedVersion)
          throw new PublicHttpError(
            409,
            'MESSAGE_VERSION_CONFLICT',
            'Reload the message before editing',
          );
        // Evaluate the wall clock AFTER acquiring the message lock, not before waiting for it.
        const {
          rows: [window],
        } = await client.query<{ allowed: boolean }>(
          "SELECT clock_timestamp()<created_at+interval '4 hours' AS allowed FROM messages WHERE id=$1",
          [messageId],
        );
        if (!window.allowed)
          throw new PublicHttpError(409, 'MESSAGE_EDIT_EXPIRED', 'The editing period has expired');
        if (row.text !== action.text) {
          await client.query(
            'UPDATE messages SET text=$2,edited_at=clock_timestamp(),version=version+1,forward_author_profile_id=NULL,forward_author_name=NULL WHERE id=$1',
            [messageId, action.text],
          );
          changed = true;
        }
      } else if (action.kind === 'self') {
        const result = await client.query(
          'INSERT INTO message_hides(message_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [messageId, actorId],
        );
        changed = Boolean(result.rowCount);
        noticeRecipients = [actorId];
      } else {
        if ((row.author_id !== actorId && (group.kind!=='group'||group.ownerId!==actorId)) || row.hidden) throw missing();
        if (!row.deleted_at) {
          await client.query(
            'UPDATE messages SET text=NULL,deleted_at=clock_timestamp(),version=version+1 WHERE id=$1',
            [messageId],
          );
          await client.query('DELETE FROM message_reactions WHERE message_id=$1',[messageId]);
          await client.query('DELETE FROM conversation_message_pins WHERE message_id=$1',[messageId]);
          await client.query('DELETE FROM message_attachments WHERE message_id=$1',[messageId]);
          changed = true;
        }
        noticeRecipients = group.accountIds.filter(id=>id!==row.author_id);
      }
      if (noticeRecipients.length) {
        const result = await client.query(
          "UPDATE notifications SET read_at=GREATEST(created_at,clock_timestamp()) WHERE recipient_id=ANY($1::uuid[]) AND message_id=$2 AND kind='message' AND read_at IS NULL",
          [noticeRecipients, messageId],
        );
        if (!result.rowCount) noticeRecipients = [];
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    if (changed) this.events.changed(recipients, conversationId);
    for(const recipient of noticeRecipients)this.notificationEvents.changed(recipient);
  }
}
