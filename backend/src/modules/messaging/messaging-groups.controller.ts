import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { SessionsService } from '../identity/sessions.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { SESSION_ORIGIN } from '../identity/session-http';
import { messagingActor, type MessagingHttpRequest, type MessagingHttpResponse } from './messaging-http-access';
import { messagingId } from './messaging.validation';
import { MessagingGroupsService } from './messaging-groups.service';
import { MessagingReadsService } from './messaging-reads.service';
import { groupProfileId } from './messaging-groups.validation';
import { MessagingGroupAvatarService } from './messaging-group-avatar.service';

@Controller('api/v1/messaging')
export class MessagingGroupsController {
  constructor(private readonly groups: MessagingGroupsService,private readonly reads: MessagingReadsService,
    private readonly sessions: SessionsService,private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string|null,private readonly avatars:MessagingGroupAvatarService) {}
  private async actor(request: MessagingHttpRequest,response: MessagingHttpResponse,mutation=true) {
    const actor=await messagingActor(this.sessions,this.origin,request,response,mutation);
    this.limiter.check(`messaging:group:${mutation?'write':'read'}:${actor}`,mutation?30:60);
    return actor;
  }
  @Post('groups')
  async create(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Body() body:unknown) {
    const actor=await this.actor(req,res);return this.reads.one(actor,await this.groups.create(actor,body));
  }
  @Get('groups/candidates')
  async candidates(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Query() query:Record<string,unknown>) {
    return this.groups.candidates(await this.actor(req,res,false),query);
  }
  @Get('conversations/:id/avatar')
  async avatar(@Req() req:MessagingHttpRequest,@Res() res:MessagingHttpResponse&{end:(data:Buffer)=>void},@Param('id') id:string) {
    const actor=await this.actor(req,res,false);
    const image=await this.avatars.read(actor,messagingId(id));
    res.setHeader('Content-Type','image/webp');res.setHeader('Content-Length',String(image.length));res.end(image);
  }
  @Get('conversations/:id/members')
  async members(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Query() query:Record<string,unknown>) {
    return this.groups.members(await this.actor(req,res,false),messagingId(id),query);
  }
  @Post('conversations/:id/members')
  async add(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Body() body:unknown) {
    const actor=await this.actor(req,res),conversation=messagingId(id);await this.groups.add(actor,conversation,body);return this.reads.one(actor,conversation);
  }
  @Delete('conversations/:id/members/:profileId')
  async remove(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Param('profileId') profile:string) {
    const actor=await this.actor(req,res),conversation=messagingId(id);await this.groups.remove(actor,conversation,groupProfileId(Number(profile)));return this.reads.one(actor,conversation);
  }
  @Post('conversations/:id/ownership')
  async transfer(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Body() body:unknown) {
    const actor=await this.actor(req,res),conversation=messagingId(id);await this.groups.transfer(actor,conversation,body);return this.reads.one(actor,conversation);
  }
  @Post('conversations/:id/leave')
  async leave(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Body() body:unknown) {
    await this.groups.leave(await this.actor(req,res),messagingId(id),body);return {ok:true};
  }
  @Delete('conversations/:id/group')
  async delete(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Body() body:unknown) {
    await this.groups.delete(await this.actor(req,res),messagingId(id),body);return {ok:true};
  }
  @Patch('conversations/:id/group')
  async update(@Req() req:MessagingHttpRequest,@Res({passthrough:true}) res:MessagingHttpResponse,@Param('id') id:string,@Body() body:unknown) {
    const actor=await this.actor(req,res),conversation=messagingId(id);await this.groups.update(actor,conversation,body);return this.reads.one(actor,conversation);
  }
}
