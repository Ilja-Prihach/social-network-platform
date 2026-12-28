import {
  Body,
  Controller,
  Delete,
  Get,
  Head,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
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
import { UsernameSetupService, validateUsernameSetup } from './username-setup.service';
import { FollowsService } from '../follows/follows.service';
import type { FollowPage } from '../follows/follows.service';
import { followPage, type FollowListKind } from '../follows/follows.validation';

type ProfileRequest = { headers: IncomingHttpHeaders };
type ProfileResponse = { setHeader(name: string, value: string): void };

@Controller('api/v1')
export class ProfilesController {
  constructor(
    private readonly profiles: ProfilesService,
    private readonly sessions: SessionsService,
    private readonly follows: FollowsService,
    private readonly usernameSetup: UsernameSetupService,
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

  @Put('users/profile/username')
  @HttpCode(204)
  async completeUsername(
    @Body() body: unknown,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<void> {
    const user = await this.currentUser(request, response);
    assertSessionMutation(request.headers, this.origin());
    if (request.headers['x-expected-viewer'] !== user.userId)
      throw new PublicHttpError(409, 'VIEWER_CHANGED', 'The active account has changed');
    await this.usernameSetup.complete(user.userId, validateUsernameSetup(body));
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
    const user = await this.currentUser(request, response);
    return this.profiles.getVisibleProfile(profileId, user.userId);
  }

  @Get('profiles/:profileId/followers')
  followers(
    @Param('profileId') profileId: string,
    @Query() query: Record<string, unknown>,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<FollowPage> {
    return this.followList(profileId, 'followers', query, request, response);
  }

  @Get('profiles/:profileId/following')
  following(
    @Param('profileId') profileId: string,
    @Query() query: Record<string, unknown>,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
  ): Promise<FollowPage> {
    return this.followList(profileId, 'following', query, request, response);
  }

  private async followList(
    profileId: string,
    kind: FollowListKind,
    query: Record<string, unknown>,
    request: ProfileRequest,
    response: ProfileResponse,
  ): Promise<FollowPage> {
    await this.currentUser(request, response);
    const input = followPage(query);
    const accountId = await this.profiles.requireVisibleProfile(profileId);
    return this.follows.page(accountId, kind, input);
  }

  @Put('profiles/:profileId/follow')
  @HttpCode(204)
  follow(
    @Param('profileId') profileId: string,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
    @Body() body: unknown,
  ): Promise<void> {
    return this.setFollowing(request, response, profileId, body, true);
  }

  @Delete('profiles/:profileId/follow')
  @HttpCode(204)
  unfollow(
    @Param('profileId') profileId: string,
    @Req() request: ProfileRequest,
    @Res({ passthrough: true }) response: ProfileResponse,
    @Body() body: unknown,
  ): Promise<void> {
    return this.setFollowing(request, response, profileId, body, false);
  }

  private async setFollowing(
    request: ProfileRequest,
    response: ProfileResponse,
    profileId: string,
    body: unknown,
    following: boolean,
  ): Promise<void> {
    const user = await this.currentUser(request, response);
    assertSessionMutation(request.headers, this.origin());
    if (
      body !== undefined &&
      (body === null || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
    )
      throw new PublicHttpError(400, 'VALIDATION_ERROR', 'No request fields are allowed');
    await this.follows.set(user.userId, profileId, following);
  }
}
