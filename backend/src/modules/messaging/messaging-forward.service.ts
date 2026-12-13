import type { PushConfig } from '../../config/push-config';
import { PUSH_CONFIG } from '../push/push-http-access';
import { pushEnqueueQuery } from '../push/push-enqueue';
import {Inject,Injectable,Optional} from '@nestjs/common';
import {DatabaseService} from '../../infrastructure/database/database.service';
import {PublicHttpError} from '../../shared/public-http-error';
import {MessagingEventsService} from './messaging-events.service';
import {NotificationEventsService} from '../notifications/notification-events.service';
import {MessagingAccessService} from './messaging-access.service';

@Injectable()
export class MessagingForwardService {
 constructor(private readonly database:DatabaseService,private readonly events:MessagingEventsService,private readonly notices:NotificationEventsService,private readonly access:MessagingAccessService,@Optional() @Inject(PUSH_CONFIG) private readonly pushConfig:PushConfig|null=null){}
 async forward(actorId:string,conversationId:string,messageId:string,clientMessageId:string):Promise<{id:string}>{
  const client=await this.database.pool.connect();let result:{id:string}|undefined;let recipients:string[]=[];let changed=false;const notices:{recipient:string;id:number}[]=[];
  try{
   await client.query('BEGIN');
   const target=await this.access.require(actorId,conversationId,client,'write');
   const existing=async()=>{
    const {rows:[row]}=await client.query<{id:string;conversation_id:string;forward_source_id:string|null}>('SELECT id,conversation_id,forward_source_id FROM messages WHERE author_id=$1 AND client_message_id=$2',[actorId,clientMessageId]);
    if(row&&(row.conversation_id!==conversationId||row.forward_source_id!==messageId))throw new PublicHttpError(409,'MESSAGE_ATTEMPT_CONFLICT','Retry the original message');
    return row;
   };
   result=await existing();
   if(!result){
    const sourceConversation=await client.query<{conversation_id:string}>('SELECT conversation_id FROM messages WHERE id=$1',[messageId]);
    if(!sourceConversation.rows[0])throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    await this.access.require(actorId,sourceConversation.rows[0].conversation_id,client,'write');
    const {rows:[source]}=await client.query<{text:string;profileId:number;userName:string;attachmentHash:string}>(`SELECT m.text,m.original_attachments_hash AS "attachmentHash",COALESCE(m.forward_author_profile_id,p.public_id) AS "profileId",COALESCE(m.forward_author_name,p.user_name) AS "userName"
     FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN profiles p ON p.account_id=m.author_id
     WHERE m.id=$1 AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$2 AND cm.left_at IS NULL) AND m.deleted_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2) FOR SHARE OF m`,[messageId,actorId]);
    if(!source)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    // Recheck personal visibility after waiting for the source row lock.
    const hidden=await client.query('SELECT 1 FROM message_hides WHERE message_id=$1 AND account_id=$2',[messageId,actorId]);
    if(hidden.rows.length)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    const {rows:[created]}=await client.query<{id:string}>(`INSERT INTO messages(conversation_id,author_id,client_message_id,text,forward_source_id,forward_author_profile_id,forward_author_name,original_attachments_hash,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()) ON CONFLICT(author_id,client_message_id) DO NOTHING RETURNING id`,[conversationId,actorId,clientMessageId,source.text,messageId,source.profileId,source.userName,source.attachmentHash]);
    if(created){
     result=created;changed=true;recipients=target.accountIds.filter(id=>id!==actorId);
     await client.query('INSERT INTO message_attachments(message_id,upload_id,position) SELECT $1,upload_id,position FROM message_attachments WHERE message_id=$2',[created.id,messageId]);
     for(const recipient of recipients){
       await client.query('INSERT INTO message_receipts(message_id,recipient_id) VALUES($1,$2)',[created.id,recipient]);
       await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE',[recipient]);
       const suppressed=await client.query('SELECT 1 FROM conversation_preferences WHERE account_id=$1 AND conversation_id=$2 AND (hidden_at IS NOT NULL OR muted_forever OR mute_until>clock_timestamp())',[recipient,conversationId]);
       if(!suppressed.rowCount){
         const {rows:[notice]}=await client.query<{id:number}>("INSERT INTO notifications(kind,actor_id,recipient_id,actor_name,message_id) SELECT 'message',$1,$2,user_name,$3 FROM profiles WHERE account_id=$1 RETURNING id",[actorId,recipient,created.id]);
         if(notice){if(this.pushConfig)await client.query(pushEnqueueQuery(notice.id));notices.push({recipient,id:notice.id});}
       }
     }
    }else result=await existing();
   }
   if(!result)throw new Error('Forward conflict without canonical row');
   await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  for(const notice of notices)this.notices.changed(notice.recipient,notice.id);
  if(changed)this.events.changed([actorId,...recipients],conversationId);
  return result;
 }
}
