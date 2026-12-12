import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import {messageReactionSummaries} from './messaging-reaction-queries';
import {contextQuery} from './messaging.validation';
import type { MessageAttachment, Conversation, Message, MessageCursor, Page, MessageContextPage } from './messaging.types';

interface ConversationRow {
  hiddenAt:string|null; muteUntil:string|null; mutedForever:boolean; pinnedAt:string|null;
  id: string;
  profileId: number;
  userName: string;
  avatarId: string | null;
  createdAt: string;
  position: string;
  lastId: string | null;
  lastText: string | null;
  lastKind: MessageAttachment['kind'] | null;
  lastDeletedAt: string | null;
  lastCreatedAt: string | null;
  lastOwn: boolean;
  unreadCount: number;
}

// Text timestamps retain PostgreSQL microseconds; converting cursor fields to Date would lose them.
const conversationSelect = `SELECT c.id,
  pref.hidden_at AS "hiddenAt", pref.mute_until AS "muteUntil", COALESCE(pref.muted_forever,false) AS "mutedForever", pref.pinned_at AS "pinnedAt", p.public_id AS "profileId", p.user_name AS "userName",
  p.avatar_upload_id AS "avatarId",
  to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
  to_char(COALESCE(last.created_at,c.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position,
  (SELECT count(*)::int FROM message_receipts r JOIN messages um ON um.id=r.message_id WHERE um.conversation_id=c.id AND r.recipient_id=$1 AND r.read_at IS NULL AND um.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=um.id AND h.account_id=$1)) AS "unreadCount",
  to_char(last.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastDeletedAt",
  CASE WHEN last.text ~ '[^[:space:]]' THEN NULL ELSE (SELECT u.kind FROM message_attachments la JOIN message_uploads u ON u.id=la.upload_id WHERE la.message_id=last.id ORDER BY la.position LIMIT 1) END AS "lastKind", last.id AS "lastId", CASE WHEN last.text ~ '[^[:space:]]' THEN last.text ELSE (SELECT u.filename FROM message_attachments la JOIN message_uploads u ON u.id=la.upload_id WHERE la.message_id=last.id ORDER BY la.position LIMIT 1) END AS "lastText", last.author_id=$1 AS "lastOwn",
  to_char(last.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastCreatedAt"
  FROM direct_conversations c
  LEFT JOIN conversation_preferences pref ON pref.conversation_id=c.id AND pref.account_id=$1
  JOIN profiles p ON p.account_id=CASE WHEN c.first_account_id=$1 THEN c.second_account_id ELSE c.first_account_id END
  LEFT JOIN LATERAL (SELECT id,text,author_id,created_at,deleted_at FROM messages lm
    WHERE conversation_id=c.id AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=lm.id AND h.account_id=$1) ORDER BY created_at DESC,id DESC LIMIT 1) last ON true
  WHERE (c.first_account_id=$1 OR c.second_account_id=$1)`;

function conversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    settings: {hiddenAt:row.hiddenAt,muteUntil:row.muteUntil,mutedForever:row.mutedForever,pinnedAt:row.pinnedAt},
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
          attachmentKind: row.lastDeletedAt ? null : row.lastKind,
          deletedAt: row.lastDeletedAt,
          createdAt: row.lastCreatedAt!,
          isOwn: row.lastOwn,
        }
      : null,
  };
}

const messageSelect=`SELECT m.id,m.conversation_id AS "conversationId",p.public_id AS "authorProfileId",m.client_message_id AS "clientMessageId",m.text,m.version,
 to_char(m.edited_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "editedAt",to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deletedAt",
 to_char(m.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",to_char(r.delivered_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "deliveredAt",to_char(r.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "readAt"
 FROM messages m JOIN profiles p ON p.account_id=m.author_id LEFT JOIN message_receipts r ON r.message_id=m.id`;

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
    return (await this.decorate(actorId,rows))[0];
  }

  async unread(actorId: string): Promise<{ count: number }> {
    const { rows } = await this.database.pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM message_receipts r JOIN messages m ON m.id=r.message_id WHERE r.recipient_id=$1 AND r.read_at IS NULL AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM conversation_preferences cp WHERE cp.account_id=$1 AND cp.conversation_id=m.conversation_id AND cp.hidden_at IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)',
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
    return { items: await this.decorate(actorId,rows), nextCursor: null };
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

  async list(actorId: string, cursor?: MessageCursor, hidden=false): Promise<Page<Conversation>> {
    const boundary = cursor
      ? ' AND (COALESCE(last.created_at,c.created_at),c.created_at,c.id)<($2::timestamptz,$3::timestamptz,$4::uuid)'
      : '';
    const values = cursor ? [actorId, cursor.position, cursor.createdAt, cursor.id] : [actorId];
    const { rows } = await this.database.pool.query<ConversationRow>(
      conversationSelect +
        (hidden ? ' AND pref.hidden_at IS NOT NULL' : ' AND pref.hidden_at IS NULL') + ' AND pref.pinned_at IS NULL' + boundary +
        ' ORDER BY COALESCE(last.created_at,c.created_at) DESC,c.created_at DESC,c.id DESC LIMIT 21',
      values,
    );
    const pinned=cursor?[]:(await this.database.pool.query<ConversationRow>(conversationSelect+(hidden?' AND pref.hidden_at IS NOT NULL':' AND pref.hidden_at IS NULL')+' AND pref.pinned_at IS NOT NULL ORDER BY pref.pinned_at DESC,c.id DESC LIMIT 3',[actorId])).rows;
    const page = rows.slice(0, 20);
    const last = page.at(-1);
    return {
      items: [...pinned,...page].map(conversation),
      nextCursor:
        rows.length > 20 && last ? `${hidden?'hidden':'list'}|${last.position}|${last.createdAt}|${last.id}` : null,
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
      items: await this.decorate(actorId,page),
      nextCursor: rows.length > 30 && last ? `${id}|${last.createdAt}|${last.id}` : null,
    };
  }

  async visibleMessages(actor:string,conversation:string,ids:string[]):Promise<Message[]>{
    if(!ids.length)return [];
    await this.one(actor,conversation);
    const {rows}=await this.database.pool.query<Message>(messageSelect+` WHERE m.conversation_id=$1 AND m.id=ANY($3::uuid[]) AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2)`,[conversation,actor,ids]);
    return this.decorate(actor,rows);
  }

  private async decorate(actor:string,items:Message[]):Promise<Message[]>{
    if(!items.length)return items;
    const {rows}=await this.database.pool.query<{id:string;pinned:boolean;deleted:boolean;replyId:string|null;quoteText:string|null;quoteKind:MessageAttachment['kind']|null;quoteDeleted:boolean;quoteHidden:boolean;quoteProfile:number|null;quoteName:string|null;forwardProfile:number|null;forwardName:string|null}>(`SELECT m.id,EXISTS(SELECT 1 FROM conversation_message_pins mp WHERE mp.message_id=m.id) AS pinned,m.deleted_at IS NOT NULL AS deleted,m.reply_to_id AS "replyId",CASE WHEN q.text ~ '[^[:space:]]' THEN left(q.text,160) ELSE (SELECT left(u.filename,160) FROM message_attachments qa JOIN message_uploads u ON u.id=qa.upload_id WHERE qa.message_id=q.id ORDER BY qa.position LIMIT 1) END AS "quoteText",CASE WHEN q.text ~ '[^[:space:]]' THEN NULL ELSE (SELECT u.kind FROM message_attachments qa JOIN message_uploads u ON u.id=qa.upload_id WHERE qa.message_id=q.id ORDER BY qa.position LIMIT 1) END AS "quoteKind",q.deleted_at IS NOT NULL AS "quoteDeleted",
     q.id IS NULL OR EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=q.id AND h.account_id=$2) AS "quoteHidden",qp.public_id AS "quoteProfile",qp.user_name AS "quoteName",m.forward_author_profile_id AS "forwardProfile",m.forward_author_name AS "forwardName"
     FROM messages m LEFT JOIN messages q ON q.id=m.reply_to_id AND q.conversation_id=m.conversation_id LEFT JOIN profiles qp ON qp.account_id=q.author_id WHERE m.id=ANY($1::uuid[])`,[items.map(item=>item.id),actor]);
    const metadata=new Map(rows.map(row=>[row.id,row]));
    const {rows:media}=await this.database.pool.query<MessageAttachment&{messageId:string}>(`SELECT a.id,a.message_id AS "messageId",u.filename,u.kind,u.mime_type AS "mimeType",u.file_size AS size,u.width,u.height,u.duration_ms AS "durationMs",u.waveform FROM message_attachments a JOIN message_uploads u ON u.id=a.upload_id WHERE a.message_id=ANY($1::uuid[]) AND u.ready ORDER BY a.message_id,a.position`,[items.map(item=>item.id)]);
    const attachments=new Map<string,MessageAttachment[]>();for(const {messageId,...file} of media){const list=attachments.get(messageId)??[];list.push(file);attachments.set(messageId,list);}
    const summaries=await messageReactionSummaries(this.database,items.map(item=>item.id),actor);
    return items.map(item=>{const row=metadata.get(item.id)!;const state=row.quoteHidden?'unavailable':row.quoteDeleted?'deleted':'available';return {...item,attachments:row.deleted?[]:attachments.get(item.id)??[],isPinned:!row.deleted&&row.pinned,
      replyTo:row.deleted||!row.replyId?null:{id:row.replyId,state,author:state==='available'&&row.quoteProfile!==null?{profileId:row.quoteProfile,userName:row.quoteName!}:null,text:state==='available'?row.quoteText:null,attachmentKind:state==='available'?row.quoteKind:null},
      forwardedFrom:!row.deleted&&row.forwardProfile!==null?{profileId:row.forwardProfile,userName:row.forwardName!}:null,
      ...(summaries.get(item.id)??{reactions:[],myReaction:null})};});
  }

  async context(actor:string,conversation:string,anchor:string,query:Record<string,unknown>):Promise<MessageContextPage>{
    await this.one(actor,conversation);
    const scope=`${conversation}:${anchor}`,cursor=contextQuery(query,scope);
    const {rows:[source]}=await this.database.pool.query<{position:string}>(`SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position FROM messages m WHERE id=$1 AND conversation_id=$2 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$3)`,[anchor,conversation,actor]);
    if(!source)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    const finish=async(items:Message[]):Promise<MessageContextPage>=>{
      if(!items.length)return {anchorId:anchor,items:[],olderCursor:null,newerCursor:null};
      const first=items[0],last=items.at(-1)!;
      const {rows:[edges]}=await this.database.pool.query<{older:boolean;newer:boolean}>(`SELECT EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) AND (m.created_at,m.id)<($3::timestamptz,$4::uuid)) AS older,
       EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) AND (m.created_at,m.id)>($5::timestamptz,$6::uuid)) AS newer`,[conversation,actor,last.createdAt,last.id,first.createdAt,first.id]);
      return {anchorId:anchor,items:await this.decorate(actor,items),olderCursor:edges.older?`${scope}|older|${last.createdAt}|${last.id}`:null,newerCursor:edges.newer?`${scope}|newer|${first.createdAt}|${first.id}`:null};
    };
    const page=async(direction:'older'|'newer',position:string,id:string,initial:boolean)=>{
      const comparison=direction==='older'?(initial?'<=':'<'):'>';
      const {rows}=await this.database.pool.query<Message>(messageSelect+` WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) AND (m.created_at,m.id)${comparison}($3::timestamptz,$4::uuid) ORDER BY m.created_at ${direction==='older'?'DESC':'ASC'},m.id ${direction==='older'?'DESC':'ASC'} LIMIT ${initial?16:31}`,[conversation,actor,position,id]);
      const size=initial?15:30,selected=rows.slice(0,size);
      return direction==='older'?selected:[...selected].reverse();
    };
    if(cursor)return finish(await page(cursor.direction,cursor.position,cursor.id,false));
    const [older,newer]=await Promise.all([page('older',source.position,anchor,true),page('newer',source.position,anchor,true)]);
    return finish([...newer,...older]);
  }

}
