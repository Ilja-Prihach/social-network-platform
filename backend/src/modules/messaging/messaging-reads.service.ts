import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { messageReactionSummaries } from './messaging-reaction-queries';
import { contextQuery } from './messaging.validation';
import { messageSelect,conversationSelect } from './messaging-read-queries';
import type { MessageAttachment,Conversation,Message,MessageCursor,Page,MessageContextPage } from './messaging.types';
interface ReadRow extends Message {authorName:string;authorAvatarId:string|null}
interface ConversationRow {
 id:string;kind:'direct'|'group';title:string|null;version:number;hiddenAt:string|null;muteUntil:string|null;mutedForever:boolean;pinnedAt:string|null;
 profileId:number;userName:string;avatarId:string|null;ownerProfileId:number;groupAvatarId:string|null;isOwner:boolean;memberCount:number;
 createdAt:string;position:string;unreadCount:number;lastId:string|null;lastKind:MessageAttachment['kind']|null;lastText:string|null;lastDeletedAt:string|null;lastCreatedAt:string|null;lastOwn:boolean;
}
function conversation(row:ConversationRow):Conversation {
 const common={id:row.id,settings:{hiddenAt:row.hiddenAt,muteUntil:row.muteUntil,mutedForever:row.mutedForever,pinnedAt:row.pinnedAt},unreadCount:row.unreadCount,createdAt:row.createdAt,
  lastMessage:row.lastId?{id:row.lastId,text:row.lastDeletedAt?null:row.lastText,attachmentKind:row.lastDeletedAt?null:row.lastKind,deletedAt:row.lastDeletedAt,createdAt:row.lastCreatedAt!,isOwn:row.lastOwn}:null};
 return row.kind==='direct'?{...common,kind:'direct',peer:{profileId:row.profileId,userName:row.userName,avatarUrl:row.avatarId?profileAvatarUrl(row.avatarId):null}}:
  {...common,kind:'group',group:{title:row.title!,avatarUrl:row.groupAvatarId?`/api/v1/messaging/conversations/${row.id}/avatar`:null,ownerProfileId:row.ownerProfileId,memberCount:row.memberCount,myRole:row.isOwner?'owner':'member',version:row.version}};
}
@Injectable()
export class MessagingReadsService {
 constructor(private readonly database:DatabaseService){}
 async sent(actor:string,id:string,message:string,own=true):Promise<Message>{
  const {rows}=await this.database.pool.query<ReadRow>(messageSelect+(own?' AND m.author_id=$1':'')+' AND m.conversation_id=$2 AND m.id=$3',[actor,id,message]);
  const result=(await this.decorate(actor,rows))[0];if(!result)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');return result;
 }
 async one(actor:string,id:string):Promise<Conversation>{
  const {rows}=await this.database.pool.query<ConversationRow>(conversationSelect+' AND c.id=$2',[actor,id]);
  if(!rows[0])throw new PublicHttpError(404,'CONVERSATION_NOT_FOUND','Conversation not found');return conversation(rows[0]);
 }
 async list(actor:string,cursor?:MessageCursor,hidden=false):Promise<Page<Conversation>>{
  const folder=hidden?' AND pref.hidden_at IS NOT NULL':' AND pref.hidden_at IS NULL';
  const values=cursor?[actor,cursor.position,cursor.createdAt,cursor.id]:[actor];
  const {rows}=await this.database.pool.query<ConversationRow>(conversationSelect+folder+' AND pref.pinned_at IS NULL'+(cursor?' AND (COALESCE(last.created_at,c.created_at),c.created_at,c.id)<($2::timestamptz,$3::timestamptz,$4::uuid)':'')+' ORDER BY COALESCE(last.created_at,c.created_at) DESC,c.created_at DESC,c.id DESC LIMIT 21',values);
  const pinned=cursor?[]:(await this.database.pool.query<ConversationRow>(conversationSelect+folder+' AND pref.pinned_at IS NOT NULL ORDER BY pref.pinned_at DESC,c.id DESC LIMIT 3',[actor])).rows;
  const selected=rows.slice(0,20),last=selected.at(-1);
  return {items:[...pinned,...selected].map(conversation),nextCursor:rows.length>20&&last?`${hidden?'hidden':'list'}|${last.position}|${last.createdAt}|${last.id}`:null};
 }
 async history(actor:string,id:string,cursor?:MessageCursor):Promise<Page<Message>>{
  await this.one(actor,id);
  const {rows}=await this.database.pool.query<ReadRow>(messageSelect+' AND m.conversation_id=$2'+(cursor?' AND (m.created_at,m.id)<($3::timestamptz,$4::uuid)':'')+' ORDER BY m.created_at DESC,m.id DESC LIMIT 31',[actor,id,...(cursor?[cursor.position,cursor.id]:[])]);
  const page=rows.slice(0,30),last=page.at(-1);
  return {items:await this.decorate(actor,page),nextCursor:rows.length>30&&last?`${id}|${last.createdAt}|${last.id}`:null};
 }
 async visibleMessages(actor:string,id:string,ids:string[]):Promise<Message[]>{
  if(!ids.length)return [];await this.one(actor,id);
  const {rows}=await this.database.pool.query<ReadRow>(messageSelect+' AND m.conversation_id=$2 AND m.id=ANY($3::uuid[]) AND m.deleted_at IS NULL',[actor,id,ids]);return this.decorate(actor,rows);
 }
 async unread(actor:string):Promise<{count:number}>{
  const {rows}=await this.database.pool.query<{count:number}>(`SELECT count(*)::int AS count FROM message_receipts r JOIN messages m ON m.id=r.message_id
   JOIN conversations c ON c.id=m.conversation_id JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.account_id=$1 AND cm.left_at IS NULL
   WHERE r.recipient_id=$1 AND r.read_at IS NULL AND m.deleted_at IS NULL AND c.deleted_at IS NULL AND (c.kind='direct' OR m.created_at>=cm.joined_at)
   AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)
   AND NOT EXISTS(SELECT 1 FROM conversation_preferences cp WHERE cp.account_id=$1 AND cp.conversation_id=c.id AND cp.hidden_at IS NOT NULL)`,[actor]);return rows[0];
 }
 async undelivered(actor:string):Promise<Page<Message>>{
  const {rows}=await this.database.pool.query<ReadRow>(messageSelect+` AND r.recipient_id=$1 AND r.delivered_at IS NULL AND m.deleted_at IS NULL AND (c.kind='direct' OR m.created_at>=viewer.joined_at) ORDER BY m.created_at,m.id LIMIT 30`,[actor]);
  return {items:await this.decorate(actor,rows),nextCursor:null};
 }
  private async decorate(actor:string,items:ReadRow[]):Promise<Message[]>{
    if(!items.length)return items;
    const {rows}=await this.database.pool.query<{id:string;pinned:boolean;deleted:boolean;replyId:string|null;quoteText:string|null;quoteKind:MessageAttachment['kind']|null;quoteDeleted:boolean;quoteHidden:boolean;quoteProfile:number|null;quoteName:string|null;forwardProfile:number|null;forwardName:string|null}>(`SELECT m.id,EXISTS(SELECT 1 FROM conversation_message_pins mp WHERE mp.message_id=m.id) AS pinned,m.deleted_at IS NOT NULL AS deleted,m.reply_to_id AS "replyId",CASE WHEN q.text ~ '[^[:space:]]' THEN left(q.text,160) ELSE (SELECT left(u.filename,160) FROM message_attachments qa JOIN message_uploads u ON u.id=qa.upload_id WHERE qa.message_id=q.id ORDER BY qa.position LIMIT 1) END AS "quoteText",CASE WHEN q.text ~ '[^[:space:]]' THEN NULL ELSE (SELECT u.kind FROM message_attachments qa JOIN message_uploads u ON u.id=qa.upload_id WHERE qa.message_id=q.id ORDER BY qa.position LIMIT 1) END AS "quoteKind",q.deleted_at IS NOT NULL AS "quoteDeleted",
     q.id IS NULL OR EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=q.id AND h.account_id=$2) AS "quoteHidden",qp.public_id AS "quoteProfile",qp.user_name AS "quoteName",m.forward_author_profile_id AS "forwardProfile",m.forward_author_name AS "forwardName"
     FROM messages m LEFT JOIN messages q ON q.id=m.reply_to_id AND q.conversation_id=m.conversation_id LEFT JOIN profiles qp ON qp.account_id=q.author_id WHERE m.id=ANY($1::uuid[]) AND NOT EXISTS(SELECT 1 FROM message_hides mh WHERE mh.message_id=m.id AND mh.account_id=$2) AND EXISTS(SELECT 1 FROM conversations vc JOIN conversation_members vm ON vm.conversation_id=vc.id WHERE vc.id=m.conversation_id AND vc.deleted_at IS NULL AND vm.account_id=$2 AND vm.left_at IS NULL)`,[items.map(item=>item.id),actor]);
    const metadata=new Map(rows.map(row=>[row.id,row]));
    const {rows:media}=await this.database.pool.query<MessageAttachment&{messageId:string}>(`SELECT a.id,a.message_id AS "messageId",u.filename,u.kind,u.mime_type AS "mimeType",u.file_size AS size,u.width,u.height,u.duration_ms AS "durationMs",u.waveform FROM message_attachments a JOIN message_uploads u ON u.id=a.upload_id WHERE a.message_id=ANY($1::uuid[]) AND u.ready ORDER BY a.message_id,a.position`,[items.map(item=>item.id)]);
    const attachments=new Map<string,MessageAttachment[]>();for(const {messageId,...file} of media){const list=attachments.get(messageId)??[];list.push(file);attachments.set(messageId,list);}
    const summaries=await messageReactionSummaries(this.database,items.map(item=>item.id),actor);
    return items.filter(item=>metadata.has(item.id)).map(item=>{const row=metadata.get(item.id)!;const state=row.quoteHidden?'unavailable':row.quoteDeleted?'deleted':'available';const {authorName,authorAvatarId,...message}=item;return {...message,author:{profileId:item.authorProfileId,userName:authorName,avatarUrl:authorAvatarId?profileAvatarUrl(authorAvatarId):null},attachments:row.deleted?[]:attachments.get(item.id)??[],isPinned:!row.deleted&&row.pinned,
      replyTo:row.deleted||!row.replyId?null:{id:row.replyId,state,author:state==='available'&&row.quoteProfile!==null?{profileId:row.quoteProfile,userName:row.quoteName!}:null,text:state==='available'?row.quoteText:null,attachmentKind:state==='available'?row.quoteKind:null},
      forwardedFrom:!row.deleted&&row.forwardProfile!==null?{profileId:row.forwardProfile,userName:row.forwardName!}:null,
      ...(summaries.get(item.id)??{reactions:[],myReaction:null})};});
  }

  async context(actor:string,conversation:string,anchor:string,query:Record<string,unknown>):Promise<MessageContextPage>{
    await this.one(actor,conversation);
    const scope=`${conversation}:${anchor}`,cursor=contextQuery(query,scope);
    const {rows:[source]}=await this.database.pool.query<{position:string}>(`SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS position FROM messages m WHERE id=$1 AND conversation_id=$2 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$3)`,[anchor,conversation,actor]);
    if(!source)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    const finish=async(items:ReadRow[]):Promise<MessageContextPage>=>{
      if(!items.length)return {anchorId:anchor,items:[],olderCursor:null,newerCursor:null};
      const first=items[0],last=items.at(-1)!;
      const {rows:[edges]}=await this.database.pool.query<{older:boolean;newer:boolean}>(`SELECT EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) AND (m.created_at,m.id)<($3::timestamptz,$4::uuid)) AS older,
       EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=$1 AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) AND (m.created_at,m.id)>($5::timestamptz,$6::uuid)) AS newer`,[conversation,actor,last.createdAt,last.id,first.createdAt,first.id]);
      return {anchorId:anchor,items:await this.decorate(actor,items),olderCursor:edges.older?`${scope}|older|${last.createdAt}|${last.id}`:null,newerCursor:edges.newer?`${scope}|newer|${first.createdAt}|${first.id}`:null};
    };
    const page=async(direction:'older'|'newer',position:string,id:string,initial:boolean)=>{
      const comparison=direction==='older'?(initial?'<=':'<'):'>';
      const {rows}=await this.database.pool.query<ReadRow>(messageSelect+` AND m.conversation_id=$2 AND (m.created_at,m.id)${comparison}($3::timestamptz,$4::uuid) ORDER BY m.created_at ${direction==='older'?'DESC':'ASC'},m.id ${direction==='older'?'DESC':'ASC'} LIMIT ${initial?16:31}`,[actor,conversation,position,id]);
      const size=initial?15:30,selected=rows.slice(0,size);
      return direction==='older'?selected:[...selected].reverse();
    };
    if(cursor)return finish(await page(cursor.direction,cursor.position,cursor.id,false));
    const [older,newer]=await Promise.all([page('older',source.position,anchor,true),page('newer',source.position,anchor,true)]);
    return finish([...newer,...older]);
  }

}
