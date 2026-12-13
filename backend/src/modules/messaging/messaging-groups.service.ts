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

}
