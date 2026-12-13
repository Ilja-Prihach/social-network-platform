import {messageReactionSummaries} from './messaging-reaction-queries';
import {Injectable} from '@nestjs/common';
import type {PoolClient} from 'pg';
import {DatabaseService} from '../../infrastructure/database/database.service';
import {PublicHttpError} from '../../shared/public-http-error';
import {profileAvatarUrl} from '../identity/profile-avatar';
import {MessagingEventsService} from './messaging-events.service';
import {messageEmoji} from './messaging.validation';
import type {MessageReactions,MessageReactorsPage} from './messaging.types';
import {MessagingAccessService} from './messaging-access.service';

@Injectable()
export class MessagingReactionsService {
 constructor(private readonly database:DatabaseService,private readonly events:MessagingEventsService,private readonly access:MessagingAccessService){}
 private async requireTarget(actor:string,conversation:string,message:string,client?:PoolClient){
  const db=client??this.database.pool;
  const membership=await this.access.require(actor,conversation,client,'write');
  const {rows:[row]}=await db.query<{id:string}>(`SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id
   WHERE m.id=$3 AND c.id=$2 AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$1 AND cm.left_at IS NULL) AND m.deleted_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1) ${client?'FOR UPDATE OF m':''}`,[actor,conversation,message]);
  if(!row)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
  if(client){const hidden=await client.query('SELECT 1 FROM message_hides WHERE message_id=$1 AND account_id=$2',[message,actor]);if(hidden.rows.length)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');}
  return membership;
 }

 async set(actor:string,conversation:string,message:string,emoji?:string):Promise<MessageReactions&{messageId:string}>{
  const selected=emoji===undefined?undefined:messageEmoji(emoji);
  const client=await this.database.pool.connect();let result:MessageReactions|undefined;let recipients:string[]=[];let changed=false;
  try{
   await client.query('BEGIN');const target=await this.requireTarget(actor,conversation,message,client);recipients=target.accountIds;
   const update=selected===undefined?await client.query('DELETE FROM message_reactions WHERE message_id=$1 AND account_id=$2',[message,actor]):await client.query(`INSERT INTO message_reactions(message_id,account_id,emoji) VALUES($1,$2,$3)
     ON CONFLICT(message_id,account_id) DO UPDATE SET emoji=EXCLUDED.emoji WHERE message_reactions.emoji IS DISTINCT FROM EXCLUDED.emoji`,[message,actor,selected]);
   changed=Boolean(update.rowCount);result=(await messageReactionSummaries(this.database,[message],actor,client)).get(message);
   await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  if(changed)this.events.changed(recipients,conversation);
  return {messageId:message,...result!};
 }
 async people(actor:string,conversation:string,message:string,input:{emoji?:string;after?:number}):Promise<MessageReactorsPage>{
  await this.requireTarget(actor,conversation,message);
  const {rows}=await this.database.pool.query<{profileId:number;userName:string;avatarId:string|null;emoji:string}>(`SELECT p.public_id AS "profileId",p.user_name AS "userName",p.avatar_upload_id AS "avatarId",r.emoji
    FROM message_reactions r JOIN messages m ON m.id=r.message_id JOIN accounts a ON a.id=r.account_id JOIN profiles p ON p.account_id=a.id
    WHERE r.message_id=$1 AND m.deleted_at IS NULL AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL
    AND EXISTS(SELECT 1 FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.id=m.conversation_id AND c.deleted_at IS NULL AND cm.account_id=$2 AND cm.left_at IS NULL)
    AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$2)
    AND ($3::text IS NULL OR r.emoji=$3) AND ($4::int IS NULL OR p.public_id>$4) ORDER BY p.public_id LIMIT 21`,[message,actor,input.emoji??null,input.after??null]);
  const items=rows.slice(0,20).map(row=>({profileId:row.profileId,userName:row.userName,avatarUrl:row.avatarId?profileAvatarUrl(row.avatarId):null,emoji:row.emoji}));
  return {items,nextCursor:rows.length>20?`${message}|${encodeURIComponent(input.emoji??'')}|${items.at(-1)!.profileId}`:null};
 }
}
