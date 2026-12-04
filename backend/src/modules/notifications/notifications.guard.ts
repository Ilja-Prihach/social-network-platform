import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import type { SessionUser } from '../identity/sessions.service';
import { SessionsService } from '../identity/sessions.service';
import {
  assertSessionMutation,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookieName,
} from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';

export interface NotificationsRequest {
  headers: IncomingHttpHeaders;
  method: string;
  user: SessionUser;
  sessionSecret: string;
}

@Injectable()
export class NotificationsGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<NotificationsRequest>();
    const response = context.switchToHttp().getResponse<ServerResponse>();
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!this.origin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    const secret = readSessionSecret(request.headers.cookie, sessionCookieName(this.origin));
    request.user = await this.sessions.me(secret);
    request.sessionSecret = secret!;
    if (request.method === 'PUT') assertSessionMutation(request.headers, this.origin);
    return true;
  }
}
