import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN, assertSessionOrigin } from '../identity/session-http';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { messagingActor } from './messaging-http-access';
import { messagingId } from './messaging.validation';
import { MessagingUploadsService } from './messaging-uploads.service';
@Controller('api/v1/messaging')
export class MessagingUploadsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly uploads: MessagingUploadsService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}
  @Post('conversations/:id/uploads')
  @HttpCode(200)
  async reserve(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse & { status(code: number): void },
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, req, res, true);
    this.limiter.check(`messaging:upload:${actor}`, 30);
    return this.uploads.reserve(actor, messagingId(id), body);
  }
  @Get('uploads/:id')
  async status(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse & { status(code: number): void },
    @Param('id') id: string,
  ) {
    return this.uploads.status(
      await messagingActor(this.sessions, this.origin, req, res),
      messagingId(id),
    );
  }
  @Put('uploads/:id')
  async upload(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse & { status(code: number): void },
    @Param('id') id: string,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, req, res);
    assertSessionOrigin(req.headers, this.origin!);
    this.limiter.check(`messaging:upload-bytes:${actor}`, 30);
    return this.uploads.receive(actor, messagingId(id), req);
  }
  @Delete('uploads/:id')
  @HttpCode(200)
  async remove(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse & { status(code: number): void },
    @Param('id') id: string,
  ) {
    return this.uploads.remove(
      await messagingActor(this.sessions, this.origin, req, res, true),
      messagingId(id),
    );
  }
}
