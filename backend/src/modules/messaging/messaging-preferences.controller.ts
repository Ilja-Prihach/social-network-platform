import { Body, Controller, Inject, Param, Patch, Req, Res } from '@nestjs/common';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN } from '../identity/session-http';
import { RegistrationLimiter } from '../identity/registration-limiter';
import {
  messagingActor,
  type MessagingHttpRequest,
  type MessagingHttpResponse,
} from './messaging-http-access';
import { messagingId } from './messaging.validation';
import { MessagingPreferencesService } from './messaging-preferences.service';
@Controller('api/v1/messaging')
export class MessagingPreferencesController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly preferences: MessagingPreferencesService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}
  @Patch('conversations/:id/preferences')
  async update(
    @Req() request: MessagingHttpRequest,
    @Res({ passthrough: true }) response: MessagingHttpResponse,
    @Param('id') rawId: string,
    @Body() body: unknown,
  ) {
    const actor = await messagingActor(this.sessions, this.origin, request, response, true);
    this.limiter.check(`messaging:preferences:${actor}`, 60);
    return this.preferences.update(actor, messagingId(rawId), body);
  }
}
