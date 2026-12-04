import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import {
  assertSessionMutation,
  assertSessionOrigin,
  readSessionSecret,
  SESSION_ORIGIN,
  sessionCookieName,
} from '../identity/session-http';
import { SessionsService } from '../identity/sessions.service';
import type { SessionUser } from '../identity/sessions.service';
import { Reflector } from '@nestjs/core';

export const POST_IMAGE_UPLOAD = Symbol('POST_IMAGE_UPLOAD');

export interface PostImagesRequest {
  headers: IncomingHttpHeaders;
  method: string;
  user: SessionUser;
}

@Injectable()
export class PostImagesGuard implements CanActivate {
  private activeUploads = 0;

  constructor(
    private readonly sessions: SessionsService,
    private readonly reflector: Reflector,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<PostImagesRequest>();
    const response = context.switchToHttp().getResponse<ServerResponse>();
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!this.origin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    request.user = await this.sessions.me(
      readSessionSecret(request.headers.cookie, sessionCookieName(this.origin)),
    );
    if (
      request.method === 'POST' &&
      this.reflector.get<boolean>(POST_IMAGE_UPLOAD, context.getHandler())
    ) {
      assertSessionOrigin(request.headers, this.origin);
      const contentType = request.headers['content-type'] ?? '';
      if (
        contentType.split(';', 1)[0].trim().toLowerCase() !== 'multipart/form-data' ||
        !/(?:^|;)\s*boundary=(?:"[^"\r\n]+"|[^;\s]+)(?:;|$)/i.test(contentType)
      )
        throw new PublicHttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Multipart photos are required');
      if (this.activeUploads >= 2)
        throw new PublicHttpError(503, 'IMAGE_UPLOAD_BUSY', 'Photo upload is busy. Try again');
      this.activeUploads++;
      let released = false;
      const release = () => {
        if (!released) {
          released = true;
          this.activeUploads--;
        }
      };
      response.once('finish', release);
      response.once('close', release);
    } else if (
      request.method === 'POST' ||
      request.method === 'PUT' ||
      request.method === 'DELETE'
    ) {
      assertSessionMutation(request.headers, this.origin);
    }
    return true;
  }
}
