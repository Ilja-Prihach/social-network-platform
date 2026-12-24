import { Controller, Get, Header, Inject, Query, Req } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';
import { FeedService } from './feed.service';
import { feedPage } from './feed.validation';

@Controller('api/v1/feed')
export class FeedController {
  constructor(private readonly feed: FeedService, private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async page(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    const viewer = await this.viewer(req.headers);
    return this.feed.page(feedPage(query), viewer);
  }

  @Get('tags')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async tags(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    await this.viewer(req.headers);
    return this.feed.tags(query);
  }

  @Get('recommendations')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async recommendations(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    return this.feed.recommendations(query, await this.viewer(req.headers));
  }

  private async viewer(headers: IncomingHttpHeaders): Promise<string | undefined> {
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
