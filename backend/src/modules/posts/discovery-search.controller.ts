import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import { DiscoveryAccess } from './discovery-access.service';
import { DiscoverySearchService } from './discovery-search.service';

@Controller('api/v1/search')
export class DiscoverySearchController {
  constructor(private readonly search: DiscoverySearchService, private readonly access: DiscoveryAccess) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async page(@Req() req: { headers: IncomingHttpHeaders }, @Query() query: Record<string, unknown>) {
    return this.search.search(query, await this.access.viewer(req.headers));
  }
}
