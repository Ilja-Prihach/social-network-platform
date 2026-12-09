import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN } from '../identity/session-http';
import { RegistrationLimiter } from '../identity/registration-limiter';
import {
  messagingActor,
  type MessagingHttpRequest,
  type MessagingHttpResponse,
} from './messaging-http-access';
import { messageFields, messagingCursor, messagingId } from './messaging.validation';
import { MessagingPinsService } from './messaging-pins.service';
@Controller('api/v1/messaging')
export class MessagingPinsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly pins: MessagingPinsService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}
  @Get('conversations/:id/pins')
  async list(
    @Req() request: MessagingHttpRequest,
    @Res({ passthrough: true }) response: MessagingHttpResponse,
    @Param('id') rawId: string,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, request, response),
      id = messagingId(rawId);
    return this.pins.list(actor, id, messagingCursor(query, `pins:${id}`));
  }
  @Put('conversations/:id/messages/:messageId/pin')
  async pin(
    @Req() request: MessagingHttpRequest,
    @Res({ passthrough: true }) response: MessagingHttpResponse,
    @Param('id') rawId: string,
    @Param('messageId') rawMessage: string,
    @Body() body: unknown,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, request, response, true);
    if (body !== undefined && body !== null) messageFields(body, []);
    this.limiter.check(`messaging:pins:${actor}`, 60);
    return this.pins.set(actor, messagingId(rawId), messagingId(rawMessage), true);
  }
  @Delete('conversations/:id/messages/:messageId/pin')
  @HttpCode(200)
  async unpin(
    @Req() request: MessagingHttpRequest,
    @Res({ passthrough: true }) response: MessagingHttpResponse,
    @Param('id') rawId: string,
    @Param('messageId') rawMessage: string,
    @Body() body: unknown,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, request, response, true);
    if (body !== undefined && body !== null) messageFields(body, []);
    this.limiter.check(`messaging:pins:${actor}`, 60);
    return this.pins.set(actor, messagingId(rawId), messagingId(rawMessage), false);
  }
}
