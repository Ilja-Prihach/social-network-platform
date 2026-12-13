import { Body, Controller, Get, Inject, Put, Req, Res } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { SessionsService } from '../identity/sessions.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { SESSION_ORIGIN } from '../identity/session-http';
import type { MessagingHttpRequest, MessagingHttpResponse } from '../messaging/messaging-http-access';
import { pushActor } from './push-http-access';
import { PushPreferencesService } from './push-preferences.service';
@Controller('api/v1/push/preferences')
export class PushPreferencesController {
  constructor(private readonly prefs:PushPreferencesService,private readonly sessions:SessionsService,private readonly database:DatabaseService,
    private readonly limiter:RegistrationLimiter,@Inject(SESSION_ORIGIN) private readonly origin:string|null){}
  @Get()
  async get(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse){
    const actor=await pushActor(this.sessions,this.database,this.origin,req,res,false);
    this.limiter.check(`push:prefs:read:${actor.accountId}`,60);return this.prefs.get(actor.accountId);
  }
  @Put()
  async save(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Body() body:unknown){
    const actor=await pushActor(this.sessions,this.database,this.origin,req,res,true);
    this.limiter.check(`push:prefs:write:${actor.accountId}`,20);return this.prefs.save(actor.accountId,body);
  }
}
