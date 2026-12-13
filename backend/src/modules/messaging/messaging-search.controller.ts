import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import { SessionsService } from '../identity/sessions.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { SESSION_ORIGIN } from '../identity/session-http';
import { messagingActor, type MessagingHttpRequest, type MessagingHttpResponse } from './messaging-http-access';
import { MessagingSearchService } from './messaging-search.service';

@Controller('api/v1/messaging')
export class MessagingSearchController {
  constructor(
    private readonly search: MessagingSearchService,
    private readonly sessions: SessionsService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}

  @Get('search')
  async find(
    @Req() request: MessagingHttpRequest,
    @Res({ passthrough: true }) response: MessagingHttpResponse,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, request, response);
    this.limiter.check(`messaging:search:${actor}`, 30);
    return this.search.search(actor, query);
  }
}
