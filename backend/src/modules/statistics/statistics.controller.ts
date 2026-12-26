import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { PublicHttpError } from '../../shared/public-http-error';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from '../identity/session-http';
import { SessionsService } from '../identity/sessions.service';
import { StatisticsService, type AuthorStatistics } from './statistics.service';

interface StatisticsRequest {
  headers: IncomingHttpHeaders;
  query: Record<string, unknown>;
}

@Controller('api/v1/statistics')
export class StatisticsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly statistics: StatisticsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}

  @Get()
  async get(
    @Req() request: StatisticsRequest,
    @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void },
  ): Promise<AuthorStatistics> {
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!this.origin)
      throw new PublicHttpError(503, 'SESSION_UNAVAILABLE', 'Authentication is unavailable');
    const secret = readSessionSecret(request.headers.cookie, sessionCookieName(this.origin));
    const viewer = await this.sessions.me(secret);
    const expected = request.headers['x-expected-viewer'];
    if (expected !== undefined && expected !== viewer.userId)
      throw new PublicHttpError(409, 'VIEWER_MISMATCH', 'Reload the current session');
    if (Object.keys(request.query).length)
      throw new PublicHttpError(
        400,
        'VALIDATION_ERROR',
        'Statistics does not accept query parameters',
      );
    return this.statistics.getForAuthor(viewer.userId);
  }
}
