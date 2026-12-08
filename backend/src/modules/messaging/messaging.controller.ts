import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { ProfilesService } from '../identity/profiles.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import {
  assertSessionMutation,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookieName,
} from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingService } from './messaging.service';
import { MessagingReadsService } from './messaging-reads.service';
import { directRecipient, messagingCursor, messagingId, newMessage } from './messaging.validation';

type Request = { headers: IncomingHttpHeaders };
type Response = { setHeader(name: string, value: string): void };

@Controller('api/v1/messaging')
export class MessagingController {
  constructor(
    private readonly messages: MessagingService,
    private readonly reads: MessagingReadsService,
    private readonly sessions: SessionsService,
    private readonly profiles: ProfilesService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly webOrigin: string | null,
  ) {}

  private origin(): string {
    if (!this.webOrigin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    return this.webOrigin;
  }

  private async actor(request: Request, response: Response): Promise<string> {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const user = await this.sessions.me(
      readSessionSecret(request.headers.cookie, sessionCookieName(this.origin())),
    );
    const expected = messagingId(request.headers['x-expected-viewer']);
    if (expected !== user.userId)
      throw new PublicHttpError(409, 'VIEWER_MISMATCH', 'Reload your account');
    return user.userId;
  }

  @Post('direct')
  @HttpCode(200)
  async direct(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    const actor = await this.actor(request, response);
    assertSessionMutation(request.headers, this.origin());
    const profileId = directRecipient(body);
    const peer = await this.profiles.requireVisibleProfile(String(profileId));
    this.limiter.check(`messaging:create:${actor}`, 10);
    const result = await this.messages.getOrCreate(actor, peer);
    return this.reads.one(actor, result.id);
  }

  @Get('undelivered')
  async undelivered(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Query() query: Record<string, unknown>) {
    const actor = await this.actor(request, response);
    if (Object.keys(query).length) throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the messaging parameters');
    return this.reads.undelivered(actor);
  }

  @Get('unread')
  async unread(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Query() query: Record<string, unknown>) {
    const actor = await this.actor(request, response);
    if (Object.keys(query).length) throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the messaging parameters');
    return this.reads.unread(actor);
  }

  @Get('conversations')
  async list(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await this.actor(request, response);
    return this.reads.list(actor, messagingCursor(query, 'list'));
  }

  @Get('conversations/:id/messages')
  async history(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Param('id') rawId: string,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await this.actor(request, response),
      id = messagingId(rawId);
    return this.reads.history(actor, id, messagingCursor(query, id));
  }

  @Get('conversations/:id')
  async detail(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Param('id') rawId: string,
  ) {
    const actor = await this.actor(request, response);
    return this.reads.one(actor, messagingId(rawId));
  }

  @Post('conversations/:id/messages')
  @HttpCode(200)
  async send(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Param('id') rawId: string,
    @Body() body: unknown,
  ) {
    const actor = await this.actor(request, response);
    assertSessionMutation(request.headers, this.origin());
    const conversationId = messagingId(rawId),
      input = newMessage(body);
    this.limiter.check(`messaging:send:${actor}`, 30);
    const message = await this.messages.append(
      actor,
      conversationId,
      input.clientMessageId,
      input.text,
    );
    return this.reads.sent(actor, conversationId, message.id);
  }
}
