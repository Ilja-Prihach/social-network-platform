import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { PostImagesGuard } from './post-images.guard';
import type { PostImagesRequest } from './post-images.guard';
import { postInteger, postPage, validatePost, validatePostUpdate } from './post.validation';
import { PostsService } from './posts.service';

@Controller('api/v1/posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  @UseGuards(PostImagesGuard)
  create(
    @Req() request: PostImagesRequest,
    @Body() body: unknown,
  ): ReturnType<PostsService['create']> {
    return this.posts.create(request.user.userId, validatePost(body));
  }

  @Put(':postId')
  @HttpCode(204)
  @UseGuards(PostImagesGuard)
  update(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Body() body: unknown,
  ): Promise<void> {
    return this.posts.update(request.user.userId, postInteger(postId), validatePostUpdate(body));
  }

  @Delete(':postId')
  @HttpCode(204)
  @UseGuards(PostImagesGuard)
  remove(@Req() request: PostImagesRequest, @Param('postId') postId: string): Promise<void> {
    return this.posts.remove(request.user.userId, postInteger(postId));
  }

  @Get('all/:cursor')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  all(
    @Param('cursor') cursor: string,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostsService['page']> {
    return this.posts.page(postPage(query, 12, cursor));
  }

  @Get(['user/:profileId', 'user/:profileId/:cursor'])
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  user(
    @Param('profileId') profileId: string,
    @Param('cursor') cursor: string | undefined,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostsService['page']> {
    return this.posts.page(postPage(query, 8, cursor), postInteger(profileId));
  }

  @Get(':postId/images/:uploadId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(
    @Param('postId') postId: string,
    @Param('uploadId', new ParseUUIDPipe({ version: '4' })) uploadId: string,
  ): Promise<StreamableFile> {
    const { image, stream } = await this.posts.image(postInteger(postId), uploadId);
    return new StreamableFile(stream, {
      type: image.mimeType,
      length: image.fileSize,
      disposition: 'inline',
    });
  }

  @Get(':postId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  read(@Param('postId') postId: string): ReturnType<PostsService['read']> {
    return this.posts.read(postInteger(postId));
  }
}
