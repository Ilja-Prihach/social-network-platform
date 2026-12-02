import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { createHash } from 'node:crypto';
import { PublicHttpError } from '../../shared/public-http-error';
import { RegistrationLimiter } from './registration-limiter';
import { SessionsService } from './sessions.service';
import type { SessionUser, SessionsList } from './sessions.service';
import {
  assertSessionMutation,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookie,
  sessionCookieName,
  validateLogin,
} from './session-http';

interface SessionRequest {
  headers: IncomingHttpHeaders;
  ip?: string;
  socket: { remoteAddress?: string };
}

interface SessionResponse {
  setHeader(name: string, value: string): void;
}

@Controller('api/v1')
export class SessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly limiter: RegistrationLimiter,
    @Inject(SESSION_ORIGIN) private readonly webOrigin: string | null,
  ) {}

  private origin(): string {
    if (!this.webOrigin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    return this.webOrigin;
  }

  private secret(request: SessionRequest, origin: string): string | undefined {
    return readSessionSecret(request.headers.cookie, sessionCookieName(origin));
  }

  @Post('auth/login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() body: unknown,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<{ ok: true }> {
    const origin = this.origin();
    assertSessionMutation(request.headers, origin);
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    this.limiter.check(`login-ip:${ip}`, 10);
    const input = validateLogin(body);
    const separator = input.email.lastIndexOf('@');
    const emailKey =
      input.email.slice(0, separator + 1) + input.email.slice(separator + 1).toLowerCase();
    this.limiter.check(`login-email:${createHash('sha256').update(emailKey).digest('hex')}`, 5);
    const session = await this.sessions.login(input, this.secret(request, origin), {
      ipAddress: ip,
      userAgent: request.headers['user-agent'],
    });
    response.setHeader('Set-Cookie', sessionCookie(origin, session.secret, session.expiresAt));
    return { ok: true };
  }

  @Get('auth/me')
  @Header('Cache-Control', 'no-store')
  async me(@Req() request: SessionRequest): Promise<SessionUser> {
    return this.sessions.me(this.secret(request, this.origin()));
  }

  @Post('auth/logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<void> {
    const origin = this.origin();
    assertSessionMutation(request.headers, origin);
    await this.sessions.logout(this.secret(request, origin));
    response.setHeader('Set-Cookie', sessionCookie(origin));
  }

  @Post('auth/session/renew')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async renew(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<{ renewAfterSeconds: number }> {
    const origin = this.origin();
    assertSessionMutation(request.headers, origin);
    const secret = this.secret(request, origin);
    const renewed = await this.sessions.renew(secret);
    if (renewed.expiresAt)
      response.setHeader('Set-Cookie', sessionCookie(origin, secret, renewed.expiresAt));
    return { renewAfterSeconds: renewed.renewAfterSeconds };
  }

  @Get('sessions')
  async list(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<SessionsList> {
    response.setHeader('Cache-Control', 'no-store');
    return this.sessions.list(this.secret(request, this.origin()));
  }

  @Delete('sessions/terminate-all')
  @HttpCode(204)
  async terminateAll(
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'no-store');
    const origin = this.origin();
    assertSessionMutation(request.headers, origin);
    await this.sessions.terminate(
      this.secret(request, origin),
      undefined,
      request.headers['x-session-id']?.toString(),
    );
  }

  @Delete('sessions/:sessionId')
  @HttpCode(204)
  async terminateOne(
    @Param('sessionId') sessionId: string,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: SessionResponse,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'no-store');
    const origin = this.origin();
    assertSessionMutation(request.headers, origin);
    await this.sessions.terminate(
      this.secret(request, origin),
      sessionId,
      request.headers['x-session-id']?.toString(),
    );
  }
}
