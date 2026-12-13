import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingAccessService, missingConversation, type ConversationAccess } from './messaging-access.service';
import { MessagingEventsService } from './messaging-events.service';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { profileAvatarUrl } from '../identity/profile-avatar';
import { createGroupBody, groupProfileId, groupProfileIds, groupTitle, groupVersion } from './messaging-groups.validation';
import { messageFields, messagingId } from './messaging.validation';
import { MessagingGroupAvatarService } from './messaging-group-avatar.service';

const conflict = () => new PublicHttpError(409,'GROUP_VERSION_CONFLICT','The group changed. Refresh and try again');

@Injectable()
export class MessagingGroupsService {
  constructor(private readonly database: DatabaseService, private readonly access: MessagingAccessService,
    private readonly events: MessagingEventsService, private readonly notices: NotificationEventsService,private readonly avatars:MessagingGroupAvatarService) {}

  private async profiles(client: PoolClient, ids: number[]): Promise<string[]> {
    const {rows}=await client.query<{account_id:string}>(`SELECT p.account_id FROM profiles p JOIN accounts a ON a.id=p.account_id
      WHERE p.public_id=ANY($1::int[]) AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL ORDER BY p.account_id`,[ids]);
    if(rows.length!==ids.length)throw new PublicHttpError(400,'INVALID_RECIPIENT','Select available users');
    return rows.map(row=>row.account_id);
  }

  async candidates(actor:string,query:Record<string,unknown>) {
    const fields=messageFields(query,['q'],['cursor']);
    const q=groupTitle(fields.q);
    if(Array.from(q).length<2)throw new PublicHttpError(400,'VALIDATION_ERROR','Enter at least two characters');
    const scope=createHash('sha256').update(JSON.stringify([actor,q])).digest('hex');
    let after=0;
    if(fields.cursor!==undefined){
      if(typeof fields.cursor!=='string')throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid candidate cursor');
      const [expected,value,...extra]=fields.cursor.split('|');
      if(expected!==scope||extra.length||!/^\d+$/.test(value??''))throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid candidate cursor');
      after=groupProfileId(Number(value));
    }
    const pattern='%'+q.replace(/[!%_]/g,'!$&')+'%';
    const {rows}=await this.database.pool.query<{profileId:number;userName:string;avatarId:string|null}>(`SELECT p.public_id AS "profileId",p.user_name AS "userName",p.avatar_upload_id AS "avatarId"
      FROM profiles p JOIN accounts a ON a.id=p.account_id WHERE p.account_id<>$1 AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL
      AND p.user_name ILIKE $2 ESCAPE '!' AND p.public_id>$3 ORDER BY p.public_id LIMIT 21`,[actor,pattern,after]);
    const items=rows.slice(0,20).map(({avatarId,...row})=>({...row,avatarUrl:avatarId?profileAvatarUrl(avatarId):null}));
    return {items,nextCursor:rows.length>20?`${scope}|${items.at(-1)!.profileId}`:null};
  }

  async create(actor: string, body: unknown): Promise<string> {
    const input=createGroupBody(body);
    const hash=createHash('sha256').update(JSON.stringify([input.title,input.memberProfileIds])).digest('hex');
    const client=await this.database.pool.connect();
    let recipients:string[]=[],id='';
    try {
      await client.query('BEGIN');
      // Serializes creator attempts without a second attempt/cache table.
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE',[actor]);
      const {rows:[known]}=await client.query<{id:string;original_create_hash:string;deleted_at:string|null}>(
        'SELECT id,original_create_hash,deleted_at FROM conversations WHERE created_by_account_id=$1 AND client_group_id=$2',[actor,input.clientGroupId]);
      if(known){
        if(known.deleted_at)throw missingConversation();
        await this.access.require(actor,known.id,client);
        if(known.original_create_hash!==hash)throw new PublicHttpError(409,'GROUP_ATTEMPT_CONFLICT','The group attempt changed');
        id=known.id;
      }else{
        const peers=await this.profiles(client,input.memberProfileIds);
        if(peers.includes(actor))throw new PublicHttpError(400,'INVALID_RECIPIENT','Select other users');
        id=randomUUID();recipients=[actor,...peers];
        await client.query(`INSERT INTO conversations(id,kind,title,owner_account_id,created_by_account_id,client_group_id,original_create_hash)
          VALUES($1,'group',$2,$3,$3,$4,$5)`,[id,input.title,actor,input.clientGroupId,hash]);
        await client.query('INSERT INTO conversation_members(conversation_id,account_id) SELECT $1,unnest($2::uuid[])',[id,recipients]);
      }
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    if(recipients.length)this.events.changed(recipients,id);
    return id;
  }

  private async mutate(actor: string, id: string, work: (client:PoolClient,group:ConversationAccess)=>Promise<string[]|void>, owner=true) {
    const client=await this.database.pool.connect();
    let recipients:string[]=[];
    try {
      await client.query('BEGIN');
      if(!owner)await client.query('SELECT id FROM conversations WHERE id=$1 FOR UPDATE',[id]);
      const group=await this.access.require(actor,id,client,owner?'owner':'write');
      if(group.kind!=='group')throw missingConversation();
      recipients=[...group.accountIds,...(await work(client,group)??[])];
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    this.events.changed(recipients,id);
  }

  async add(actor: string, id: string, body: unknown) {
    const ids=groupProfileIds(messageFields(body,['profileIds']).profileIds);
    await this.mutate(actor,id,async(client,group)=>{
      const peers=await this.profiles(client,ids);
      const added=peers.filter(peer=>!group.accountIds.includes(peer));
      if(group.accountIds.length+added.length>100)throw new PublicHttpError(409,'GROUP_MEMBER_LIMIT','A group can have up to 100 members');
      if(!added.length)return;
      await client.query(`INSERT INTO conversation_members(conversation_id,account_id) SELECT $1,unnest($2::uuid[])
        ON CONFLICT(conversation_id,account_id) DO UPDATE SET left_at=NULL,joined_at=clock_timestamp(),epoch=conversation_members.epoch+1`,[id,added]);
      // Rejoining makes the chat visible, but cannot restore a retired pin on
      // top of three chats pinned while this membership was inactive.
      await client.query('UPDATE conversation_preferences SET hidden_at=NULL,pinned_at=NULL WHERE conversation_id=$1 AND account_id=ANY($2::uuid[])',[id,added]);
      await client.query('UPDATE conversations SET version=version+1 WHERE id=$1',[id]);
      return added;
    });
  }

  private async clearNotices(client: PoolClient, id: string, recipients: string[]) {
    await client.query('DELETE FROM notifications n USING messages m WHERE n.message_id=m.id AND m.conversation_id=$1 AND n.recipient_id=ANY($2::uuid[])',[id,recipients]);
  }

  async remove(actor: string, id: string, profileId: number) {
    groupProfileId(profileId);
    let removed:string|undefined;
    await this.mutate(actor,id,async(client)=>{
      const {rows:[target]}=await client.query<{account_id:string}>(`SELECT cm.account_id FROM conversation_members cm JOIN profiles p ON p.account_id=cm.account_id WHERE cm.conversation_id=$1 AND p.public_id=$2`,[id,profileId]);
      if(!target)throw missingConversation();
      if(target.account_id===actor)throw new PublicHttpError(403,'GROUP_OWNER_CANNOT_LEAVE','Transfer ownership before leaving');
      const changed=await client.query('UPDATE conversation_members SET left_at=COALESCE(left_at,clock_timestamp()) WHERE conversation_id=$1 AND account_id=$2 AND left_at IS NULL',[id,target.account_id]);
      if(changed.rowCount){removed=target.account_id;await this.clearNotices(client,id,[removed]);await client.query('UPDATE conversations SET version=version+1 WHERE id=$1',[id]);}
      return [target.account_id];
    });
    if(removed)this.notices.changed(removed);
  }

  async transfer(actor: string,id: string,body: unknown) {
    const fields=messageFields(body,['profileId','expectedVersion']),profile=groupProfileId(fields.profileId),version=groupVersion(fields.expectedVersion);
    await this.mutate(actor,id,async(client,group)=>{
      if(group.version!==version)throw conflict();
      const {rows:[target]}=await client.query<{account_id:string}>(`SELECT cm.account_id FROM conversation_members cm JOIN profiles p ON p.account_id=cm.account_id JOIN accounts a ON a.id=cm.account_id
        WHERE cm.conversation_id=$1 AND p.public_id=$2 AND cm.left_at IS NULL AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`,[id,profile]);
      if(!target)throw new PublicHttpError(400,'INVALID_RECIPIENT','Select an active member');
      if(target.account_id!==actor)await client.query('UPDATE conversations SET owner_account_id=$2,version=version+1 WHERE id=$1',[id,target.account_id]);
    });
  }

  async leave(actor: string,id: string,body: unknown) {
    messageFields(body,[]);
    await this.mutate(actor,id,async(client,group)=>{
      if(group.ownerId===actor)throw new PublicHttpError(403,'GROUP_OWNER_CANNOT_LEAVE','Transfer ownership or delete the group');
      await client.query('UPDATE conversation_members SET left_at=clock_timestamp() WHERE conversation_id=$1 AND account_id=$2',[id,actor]);
      await this.clearNotices(client,id,[actor]);
      await client.query('UPDATE conversations SET version=version+1 WHERE id=$1',[id]);
    },false);
    this.notices.changed(actor);
  }

  async delete(actor: string,id: string,body: unknown) {
    const version=groupVersion(messageFields(body,['expectedVersion']).expectedVersion);
    let affected:string[]=[];
    await this.mutate(actor,id,async(client,group)=>{
      if(group.version!==version)throw conflict();
      affected=group.accountIds;
      await client.query('UPDATE conversations SET deleted_at=clock_timestamp(),version=version+1,avatar_upload_id=NULL WHERE id=$1',[id]);
      await client.query('UPDATE conversation_members SET left_at=clock_timestamp() WHERE conversation_id=$1 AND left_at IS NULL',[id]);
      await this.clearNotices(client,id,affected);
    });
    for(const member of affected)this.notices.changed(member);
  }

  async update(actor: string,id: string,body: unknown) {
    const fields=messageFields(body,['expectedVersion'],['title','avatarUploadId']);
    const version=groupVersion(fields.expectedVersion);
    const title=fields.title===undefined?undefined:groupTitle(fields.title);
    const avatar=fields.avatarUploadId===undefined?undefined:fields.avatarUploadId===null?null:messagingId(fields.avatarUploadId);
    await this.mutate(actor,id,async(client,group)=>{
      if(group.version!==version)throw conflict();
      if(avatar){
        const ready=await client.query(`SELECT id FROM message_uploads WHERE id=$1 AND owner_id=$2 AND conversation_id=$3 AND ready AND kind='image'
          AND claimed_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`,[avatar,actor,id]);
        if(!ready.rowCount)throw new PublicHttpError(404,'ATTACHMENT_NOT_FOUND','Select an available image');
        await this.avatars.validate(avatar);
        await client.query('UPDATE message_uploads SET claimed_at=clock_timestamp() WHERE id=$1',[avatar]);
      }
      await client.query(`UPDATE conversations SET title=COALESCE($2,title),avatar_upload_id=CASE WHEN $3 THEN $4::uuid ELSE avatar_upload_id END,version=version+1 WHERE id=$1`,[id,title??null,avatar!==undefined,avatar??null]);
    });
  }

  async members(actor: string,id: string,query: Record<string,unknown>) {
    messageFields(query,[],['cursor']);
    let after=0;
    if(query.cursor!==undefined){
      if(typeof query.cursor!=='string')throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid member cursor');
      const [scope,value,...extra]=query.cursor.split('|');
      if(scope!==id||extra.length||!/^\d+$/.test(value??''))throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid member cursor');
      after=groupProfileId(Number(value));
    }
    await this.access.require(actor,id);
    const {rows}=await this.database.pool.query<{profileId:number;userName:string;avatarId:string|null;role:'owner'|'member'}>(`SELECT p.public_id AS "profileId",p.user_name AS "userName",p.avatar_upload_id AS "avatarId",
      CASE WHEN c.owner_account_id=cm.account_id THEN 'owner' ELSE 'member' END AS role
      FROM conversation_members cm JOIN conversations c ON c.id=cm.conversation_id JOIN profiles p ON p.account_id=cm.account_id
      WHERE cm.conversation_id=$1 AND cm.left_at IS NULL AND c.deleted_at IS NULL AND c.kind='group' AND p.public_id>$3
      AND EXISTS(SELECT 1 FROM conversation_members viewer WHERE viewer.conversation_id=c.id AND viewer.account_id=$2 AND viewer.left_at IS NULL)
      ORDER BY p.public_id LIMIT 21`,[id,actor,after]);
    const items=rows.slice(0,20).map(({avatarId,...row})=>({...row,avatarUrl:avatarId?profileAvatarUrl(avatarId):null}));
    return {items,nextCursor:rows.length>20?`${id}|${items.at(-1)!.profileId}`:null};
  }
}
