import { Body, Controller, Delete, Get, Header, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { DiscoveryAccess } from './discovery-access.service';
import { PostImagesGuard, type PostImagesRequest } from './post-images.guard';
import { SavedPostsService } from './saved-posts.service';
import { postInteger } from './post.validation';
import { commentDelete } from './post-comments.validation';

@Controller('api/v1')
@UseGuards(PostImagesGuard)
export class SavedPostsController {
  constructor(private readonly saved: SavedPostsService, private readonly access: DiscoveryAccess) {}

  @Get('saved-posts')
  @Header('Cache-Control', 'private, no-store')
  async page(@Req() req: PostImagesRequest, @Query() query: Record<string, unknown>) {
    await this.access.viewer(req.headers);
    return this.saved.page(query, req.user.userId);
  }

  @Put('posts/:postId/saved')
  async save(@Req() req: PostImagesRequest, @Param('postId') id: string, @Body() body: unknown) {
    await this.access.viewer(req.headers);
    commentDelete(body);
    return this.saved.set(req.user.userId, postInteger(id), true);
  }

  @Delete('posts/:postId/saved')
  async remove(@Req() req: PostImagesRequest, @Param('postId') id: string, @Body() body: unknown) {
    await this.access.viewer(req.headers);
    commentDelete(body);
    return this.saved.set(req.user.userId, postInteger(id), false);
  }
}
