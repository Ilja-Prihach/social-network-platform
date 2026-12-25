import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { DiscoveryAccess } from './discovery-access.service';
import { FeedService } from './feed.service';
import { feedPage } from './feed.validation';

@Controller('api/v1/feed')
export class FeedController {
  constructor(private readonly feed: FeedService, private readonly access: DiscoveryAccess) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async page(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    const viewer = await this.access.viewer(req.headers);
    return this.feed.page(feedPage(query), viewer);
  }

  @Get('tags')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async tags(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    await this.access.viewer(req.headers);
    return this.feed.tags(query);
  }

  @Get('recommendations')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async recommendations(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    return this.feed.recommendations(query, await this.access.viewer(req.headers));
  }

}
