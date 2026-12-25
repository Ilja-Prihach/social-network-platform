import { Inject, Injectable } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';

@Injectable()
export class DiscoveryAccess {
  constructor(private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null) {}

  async viewer(headers: IncomingHttpHeaders): Promise<string | undefined> {
    let viewer: string | undefined;
    if (this.origin) {
      const secret = readSessionSecret(headers.cookie, sessionCookieName(this.origin));
      if (secret) try { viewer = (await this.sessions.me(secret)).userId; }
      catch (error) { if (!(error instanceof PublicHttpError && error.getStatus() === 401)) throw error; }
    }
    if (headers['x-expected-viewer'] !== undefined && headers['x-expected-viewer'] !== (viewer ?? 'guest'))
      throw new PublicHttpError(409, 'VIEWER_CHANGED', 'Reload the current session');
    return viewer;
  }
}
