import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put, Query, Req, Res } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';
import type { PushConfig } from '../../config/push-config';
import { PublicHttpError } from '../../shared/public-http-error';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN } from '../identity/session-http';
import { RegistrationLimiter } from '../identity/registration-limiter';
import type { MessagingHttpRequest, MessagingHttpResponse } from '../messaging/messaging-http-access';
import { pushActor, PUSH_CONFIG } from './push-http-access';
import { PushSubscriptionsService } from './push-subscriptions.service';
@Controller('api/v1/push')
export class PushSubscriptionsController {
  constructor(private readonly subscriptions: PushSubscriptionsService, private readonly sessions: SessionsService,
    private readonly database: DatabaseService, private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null, @Inject(PUSH_CONFIG) private readonly config: PushConfig | null) {}
  private async actor(req: MessagingHttpRequest, res: MessagingHttpResponse, mutation = false) {
    const actor = await pushActor(this.sessions, this.database, this.origin, req, res, mutation);
    this.limiter.check(`push:${mutation?'write':'read'}:${actor.accountId}`, mutation?20:60); return actor;
  }
  @Get('configuration')
  async configuration(@Req() req: MessagingHttpRequest, @Res({passthrough:true}) res: MessagingHttpResponse) {
    await this.actor(req,res); return { available: !!this.config, publicKey: this.config?.publicKey ?? null };
  }
  @Get('subscription')
  async status(@Req() req: MessagingHttpRequest,@Res({passthrough:true}) res: MessagingHttpResponse,@Query() query: Record<string,unknown>) {
    const actor=await this.actor(req,res);
    if (Object.keys(query).some(key=>key!=='endpointHash')) throw new PublicHttpError(400,'VALIDATION_ERROR','Invalid query');
    return this.subscriptions.status(actor,query.endpointHash);
  }
  @Put('subscription')
  async bind(@Req() req: MessagingHttpRequest,@Res({passthrough:true}) res: MessagingHttpResponse,@Body() body:unknown) {
    const actor=await this.actor(req,res,true);
    if (!this.config) throw new PublicHttpError(503,'PUSH_UNAVAILABLE','Push is not configured');
    return this.subscriptions.bind(actor,body);
  }
  @Delete('subscription/:id') @HttpCode(204)
  async remove(@Req() req: MessagingHttpRequest,@Res({passthrough:true}) res: MessagingHttpResponse,@Param('id') id:string) {
    await this.subscriptions.remove(await this.actor(req,res,true),id);
  }
}
