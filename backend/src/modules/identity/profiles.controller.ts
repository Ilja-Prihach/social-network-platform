import { Controller, Get, Head, HttpCode, Inject, Param, Req, Res } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { ProfilesService } from './profiles.service';
import type { OwnProfile } from './profiles.service';
import { SessionsService } from './sessions.service';
import type { SessionUser } from './sessions.service';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from './session-http';

type ProfileRequest = { headers: IncomingHttpHeaders };
type ProfileResponse = { setHeader(name: string, value: string): void };

@Controller('api/v1')
export class ProfilesController {
  constructor(
    private readonly profiles: ProfilesService,
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly webOrigin: string | null,
  ) {}

  private currentUser(request: ProfileRequest, response: ProfileResponse): Promise<SessionUser> {
    // Set before authentication/querying, so failures cannot be cached either.
    response.setHeader('Cache-Control', 'no-store');
    if (!this.webOrigin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    const secret = readSessionSecret(request.headers.cookie, sessionCookieName(this.webOrigin));
    return this.sessions.me(secret);
  }

  @Get('users/profile')
  async own(
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<OwnProfile> {
    const user = await this.currentUser(request, response);
    return this.profiles.getOwnProfile(user.userId);
  }

  @Head('profiles/:profileId')
  @HttpCode(200)
  async exists(
    @Param('profileId') profileId: string,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<void> {
    await this.currentUser(request, response);
    await this.profiles.requireVisibleProfile(profileId);
  }
}
