import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import type { PushConfig } from '../../config/push-config';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { SessionsService } from '../identity/sessions.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { SESSION_ORIGIN } from '../identity/session-http';
import type { MessagingHttpRequest, MessagingHttpResponse } from '../messaging/messaging-http-access';
import { messagingId } from '../messaging/messaging.validation';
import { eligiblePush } from './push-eligibility';
import { pushActor, pushMissing, PUSH_CONFIG } from './push-http-access';
const fact:Record<string,string>={ru:'Новое сообщение',en:'New message',fr:'Nouveau message',es:'Nuevo mensaje',it:'Nuovo messaggio',he:'הודעה חדשה'};
@Controller('api/v1/push/deliveries')
export class PushDeliveriesController {
  constructor(private readonly sessions:SessionsService,private readonly database:DatabaseService,private readonly limiter:RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin:string|null,@Inject(PUSH_CONFIG) private readonly config:PushConfig|null){}
  @Get(':id')
  async display(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Query() query:Record<string,unknown>){
    const actor=await pushActor(this.sessions,this.database,this.origin,req,res,false);
    this.limiter.check(`push:display:${actor.accountId}`,120);
    if(Object.keys(query).some(key=>key!=='purpose')||(query.purpose!==undefined&&query.purpose!=='navigate'))throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid query');
    if(!this.config)throw pushMissing();
    const row=await eligiblePush(this.database.pool,messagingId(id),actor,undefined,query.purpose==='navigate');
    if(!row)throw pushMissing();
    return {title:row.sender,body:row.showPreview&&row.text?Array.from(row.text).slice(0,120).join(''):fact[row.locale]??fact.en,
      conversationId:row.conversationId,locale:row.locale};
  }
}
