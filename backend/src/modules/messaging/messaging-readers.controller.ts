import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN } from '../identity/session-http';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { PublicHttpError } from '../../shared/public-http-error';
import { messagingActor,type MessagingHttpRequest,type MessagingHttpResponse } from './messaging-http-access';
import { MessagingReadsService } from './messaging-reads.service';
import { messageFields,messagingId } from './messaging.validation';
import { profileAvatarUrl } from '../identity/profile-avatar';

@Controller('api/v1/messaging/conversations/:id/messages/:messageId/readers')
export class MessagingReadersController {
  constructor(private readonly database:DatabaseService,private readonly sessions:SessionsService,
    private readonly reads:MessagingReadsService,private readonly limiter:RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin:string|null){}
  @Get()
  async list(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') rawId:string,@Param('messageId') rawMessage:string,@Query() query:Record<string,unknown>){
    const actor=await messagingActor(this.sessions,this.origin,req,res),id=messagingId(rawId),message=messagingId(rawMessage);
    this.limiter.check(`messaging:readers:${actor}`,60);messageFields(query,[],['cursor']);
    await this.reads.one(actor,id);
    const source=await this.reads.visibleMessages(actor,id,[message]);if(!source.length)throw new PublicHttpError(404,'MESSAGE_NOT_FOUND','Message not found');
    let after=0;
    if(query.cursor!==undefined){
      if(typeof query.cursor!=='string')throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid reader cursor');
      const [scope,value,...extra]=query.cursor.split('|');after=Number(value);
      if(scope!==message||extra.length||!/^\d+$/.test(value??'')||!Number.isSafeInteger(after)||after<1||after>2147483647)throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid reader cursor');
    }
    const {rows}=await this.database.pool.query<{profileId:number;userName:string;avatarId:string|null}>(`SELECT p.public_id AS "profileId",p.user_name AS "userName",p.avatar_upload_id AS "avatarId"
      FROM message_receipts r JOIN messages m ON m.id=r.message_id JOIN profiles p ON p.account_id=r.recipient_id JOIN accounts a ON a.id=p.account_id
      JOIN conversations c ON c.id=m.conversation_id JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.account_id=$1 AND cm.left_at IS NULL
      WHERE m.id=$2 AND c.id=$3 AND c.deleted_at IS NULL AND m.deleted_at IS NULL AND r.read_at IS NOT NULL AND r.recipient_id<>m.author_id
      AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL AND p.public_id>$4
      AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1) ORDER BY p.public_id LIMIT 21`,[actor,message,id,after]);
    const items=rows.slice(0,20).map(({avatarId,...row})=>({...row,avatarUrl:avatarId?profileAvatarUrl(avatarId):null}));
    return {items,nextCursor:rows.length>20?`${message}|${items.at(-1)!.profileId}`:null};
  }
}
