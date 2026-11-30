import { Controller, Head, HttpCode, Inject, Param, Req, Res } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { ProfilesService } from './profiles.service';
import { SessionsService } from './sessions.service';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from './session-http';

@Controller('api/v1/profiles')
export class ProfilesController {
  constructor(
    private readonly profiles: ProfilesService,
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly webOrigin: string | null,
  ) {}

  @Head(':profileId')
  @HttpCode(200)
  async exists(
    @Param('profileId') profileId: string,
    @Req() request: { headers: IncomingHttpHeaders },
    @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void },
  ): Promise<void> {
    // Set before authentication/querying, so failures cannot be cached either.
    response.setHeader('Cache-Control', 'no-store');
    if (!this.webOrigin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    const secret = readSessionSecret(request.headers.cookie, sessionCookieName(this.webOrigin));
    await this.sessions.me(secret);
    await this.profiles.requireVisibleProfile(profileId);
  }
}
