import {Body,Controller,Delete,Get,HttpCode,Inject,Param,Put,Query,Req,Res} from '@nestjs/common';
import {SessionsService} from '../identity/sessions.service';
import {SESSION_ORIGIN} from '../identity/session-http';
import {RegistrationLimiter} from '../identity/registration-limiter';
import {MessagingReactionsService} from './messaging-reactions.service';
import {messagingActor,type MessagingHttpRequest,type MessagingHttpResponse} from './messaging-http-access';
import {messageFields,messagingId,reactionBody,reactorsQuery} from './messaging.validation';
@Controller('api/v1/messaging')
export class MessagingReactionsController{
 constructor(private readonly sessions:SessionsService,private readonly reactions:MessagingReactionsService,private readonly limiter:RegistrationLimiter,@Inject(SESSION_ORIGIN) private readonly origin:string|null){}
 @Put('conversations/:id/messages/:messageId/reaction')
 async set(@Req() request:MessagingHttpRequest,@Res({passthrough:true}) response:MessagingHttpResponse,@Param('id') id:string,@Param('messageId') messageId:string,@Body() body:unknown){
  const actor=await messagingActor(this.sessions,this.origin,request,response,true),conversation=messagingId(id),message=messagingId(messageId),emoji=reactionBody(body);
  this.limiter.check(`messaging:reaction:${actor}`,60);return this.reactions.set(actor,conversation,message,emoji);
 }
 @Delete('conversations/:id/messages/:messageId/reaction')
 @HttpCode(200)
 async remove(@Req() request:MessagingHttpRequest,@Res({passthrough:true}) response:MessagingHttpResponse,@Param('id') id:string,@Param('messageId') messageId:string,@Body() body:unknown){
  const actor=await messagingActor(this.sessions,this.origin,request,response,true),conversation=messagingId(id),message=messagingId(messageId);
  if(body!==undefined&&body!==null)messageFields(body,[]);
  this.limiter.check(`messaging:reaction:${actor}`,60);return this.reactions.set(actor,conversation,message);
 }
 @Get('conversations/:id/messages/:messageId/reactions')
 async people(@Req() request:MessagingHttpRequest,@Res({passthrough:true}) response:MessagingHttpResponse,@Param('id') id:string,@Param('messageId') messageId:string,@Query() query:Record<string,unknown>){
  const actor=await messagingActor(this.sessions,this.origin,request,response),conversation=messagingId(id),message=messagingId(messageId);
  return this.reactions.people(actor,conversation,message,reactorsQuery(query,message));
 }
}
