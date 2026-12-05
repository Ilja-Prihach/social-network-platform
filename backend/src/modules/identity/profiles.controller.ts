import {
  Body,
  Controller,
  Get,
  Head,
  HttpCode,
  Inject,
  Param,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { ProfilesService } from './profiles.service';
import type { OwnProfile, ProfileView } from './profiles.service';
import { SessionsService } from './sessions.service';
import type { SessionUser } from './sessions.service';
import {
  assertSessionMutation,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookieName,
} from './session-http';
import { validateProfileUpdate } from './profile.validation';

type ProfileRequest = { headers: IncomingHttpHeaders };
type ProfileResponse = { setHeader(name: string, value: string): void };

@Controller('api/v1')
export class ProfilesController {
  constructor(
    private readonly profiles: ProfilesService,
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly webOrigin: string | null,
  ) {}

  private origin(): string {
    if (!this.webOrigin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    return this.webOrigin;
  }

  private currentUser(request: ProfileRequest, response: ProfileResponse): Promise<SessionUser> {
    // Set before authentication/querying, so failures cannot be cached either.
    response.setHeader('Cache-Control', 'no-store');
    const secret = readSessionSecret(request.headers.cookie, sessionCookieName(this.origin()));
    return this.sessions.me(secret);
  }

  @Put('users/profile')
  @HttpCode(204)
  async update(
    @Body() body: unknown,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<void> {
    const user = await this.currentUser(request, response);
    assertSessionMutation(request.headers, this.origin());
    await this.profiles.updateOwnProfile(user.userId, validateProfileUpdate(body));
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

  @Get('profiles/:profileId')
  async view(
    @Param('profileId') profileId: string,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<ProfileView> {
    await this.currentUser(request, response);
    return this.profiles.getVisibleProfile(profileId);
  }
}
