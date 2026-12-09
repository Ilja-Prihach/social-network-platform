import {Body,Controller,HttpCode,Inject,Param,Post,Req,Res} from '@nestjs/common';
import {SessionsService} from '../identity/sessions.service';
import {SESSION_ORIGIN} from '../identity/session-http';
import {RegistrationLimiter} from '../identity/registration-limiter';
import {MessagingForwardService} from './messaging-forward.service';
import {MessagingReadsService} from './messaging-reads.service';
import {messagingActor,type MessagingHttpRequest,type MessagingHttpResponse} from './messaging-http-access';
import {forwardedMessage,messagingId} from './messaging.validation';
@Controller('api/v1/messaging')
export class MessagingForwardController{
 constructor(private readonly sessions:SessionsService,private readonly forwards:MessagingForwardService,private readonly reads:MessagingReadsService,private readonly limiter:RegistrationLimiter,@Inject(SESSION_ORIGIN) private readonly origin:string|null){}
 @Post('conversations/:id/forward')
 @HttpCode(200)
 async forward(@Req() request:MessagingHttpRequest,@Res({passthrough:true}) response:MessagingHttpResponse,@Param('id') rawId:string,@Body() body:unknown){
  const actor=await messagingActor(this.sessions,this.origin,request,response,true),id=messagingId(rawId),input=forwardedMessage(body);
  this.limiter.check(`messaging:send:${actor}`,30);
  const result=await this.forwards.forward(actor,id,input.messageId,input.clientMessageId);
  return this.reads.sent(actor,id,result.id);
 }
}
