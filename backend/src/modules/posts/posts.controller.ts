import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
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
import type { IncomingHttpHeaders } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { readSessionSecret, SESSION_ORIGIN, sessionCookieName } from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';
import { PostLikesService } from './post-likes.service';
import { PostImagesGuard } from './post-images.guard';
import type { PostImagesRequest } from './post-images.guard';
import { postInteger, postPage, validatePost, validatePostUpdate } from './post.validation';
import { PostsService } from './posts.service';
import { PostCommentReactionsService } from './post-comment-reactions.service';
import { reactionEmoji } from './post-comment-reactions.validation';
import { PostCommentsService } from './post-comments.service';
import { commentDelete, commentPage, commentUpdate, newComment } from './post-comments.validation';

@Controller('api/v1/posts')
export class PostsController {
  constructor(
    private readonly posts: PostsService,
    private readonly likes: PostLikesService,
    private readonly comments: PostCommentsService,
    private readonly reactions: PostCommentReactionsService,
    private readonly sessions: SessionsService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}

  @Post()
  @UseGuards(PostImagesGuard)
  create(
    @Req() request: PostImagesRequest,
    @Body() body: unknown,
  ): ReturnType<PostsService['create']> {
    return this.posts.create(request.user.userId, validatePost(body));
  }

  @Get(':postId/comments')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async commentsPage(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('postId') postId: string,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostCommentsService['page']> {
    return this.comments.page(
      postInteger(postId),
      commentPage(query),
      undefined,
      await this.viewer(request.headers),
    );
  }

  @Post(':postId/comments')
  @UseGuards(PostImagesGuard)
  createComment(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentsService['create']> {
    return this.comments.create(request.user.userId, postInteger(postId), newComment(body));
  }

  @Get(':postId/comments/:commentId/replies')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async repliesPage(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostCommentsService['page']> {
    return this.comments.page(
      postInteger(postId),
      commentPage(query),
      postInteger(commentId),
      await this.viewer(request.headers),
    );
  }

  @Get(':postId/comments/:commentId/context')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async commentContext(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
  ): ReturnType<PostCommentsService['context']> {
    return this.comments.context(
      postInteger(postId),
      postInteger(commentId),
      await this.viewer(request.headers),
    );
  }

  @Post(':postId/comments/:commentId/replies')
  @UseGuards(PostImagesGuard)
  createReply(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentsService['create']> {
    return this.comments.create(
      request.user.userId,
      postInteger(postId),
      newComment(body),
      postInteger(commentId),
    );
  }

  @Put(':postId/comments/:commentId/reaction')
  @UseGuards(PostImagesGuard)
  setCommentReaction(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentReactionsService['set']> {
    return this.reactions.set(
      request.user.userId,
      postInteger(postId),
      postInteger(commentId),
      reactionEmoji(body),
    );
  }

  @Delete(':postId/comments/:commentId/reaction')
  @UseGuards(PostImagesGuard)
  removeCommentReaction(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentReactionsService['set']> {
    commentDelete(body);
    return this.reactions.set(request.user.userId, postInteger(postId), postInteger(commentId));
  }

  @Put(':postId/comments/:commentId')
  @UseGuards(PostImagesGuard)
  updateComment(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentsService['update']> {
    return this.comments.update(
      request.user.userId,
      postInteger(postId),
      postInteger(commentId),
      commentUpdate(body),
    );
  }

  @Delete(':postId/comments/:commentId')
  @UseGuards(PostImagesGuard)
  removeComment(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ): ReturnType<PostCommentsService['remove']> {
    commentDelete(body);
    return this.comments.remove(request.user.userId, postInteger(postId), postInteger(commentId));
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

  @Put(':postId/like')
  @UseGuards(PostImagesGuard)
  like(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
  ): ReturnType<PostLikesService['set']> {
    return this.likes.set(request.user.userId, postInteger(postId), true);
  }

  @Delete(':postId/like')
  @HttpCode(200)
  @UseGuards(PostImagesGuard)
  unlike(
    @Req() request: PostImagesRequest,
    @Param('postId') postId: string,
  ): ReturnType<PostLikesService['set']> {
    return this.likes.set(request.user.userId, postInteger(postId), false);
  }

  @Get('feed/:cursor')
  @UseGuards(PostImagesGuard)
  feed(
    @Req() request: PostImagesRequest,
    @Param('cursor') cursor: string,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostsService['feed']> {
    this.assertExpectedViewer(request.headers, request.user.userId);
    const page = postPage(query, 12, cursor);
    if (page.direction !== 'desc')
      throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Feed order must be descending');
    return this.posts.feed(page, request.user.userId);
  }

  @Get('all/:cursor')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async all(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('cursor') cursor: string,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostsService['page']> {
    const viewerId = await this.viewer(request.headers);
    this.assertExpectedViewer(request.headers, viewerId);
    return this.posts.page(postPage(query, 12, cursor), undefined, viewerId);
  }

  @Get(['user/:profileId', 'user/:profileId/:cursor'])
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async user(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('profileId') profileId: string,
    @Param('cursor') cursor: string | undefined,
    @Query() query: Record<string, unknown>,
  ): ReturnType<PostsService['page']> {
    const viewerId = await this.viewer(request.headers);
    this.assertExpectedViewer(request.headers, viewerId);
    return this.posts.page(postPage(query, 8, cursor), postInteger(profileId), viewerId);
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
  async read(
    @Req() request: { headers: IncomingHttpHeaders },
    @Param('postId') postId: string,
  ): ReturnType<PostsService['read']> {
    const viewerId = await this.viewer(request.headers);
    this.assertExpectedViewer(request.headers, viewerId);
    return this.posts.read(postInteger(postId), viewerId);
  }
  private assertExpectedViewer(headers: IncomingHttpHeaders, viewerId?: string): void {
    const expected = headers['x-expected-viewer'];
    if (expected !== undefined && expected !== (viewerId ?? 'guest'))
      throw new PublicHttpError(409, 'VIEWER_CHANGED', 'Reload the current session');
  }

  private async viewer(headers: IncomingHttpHeaders): Promise<string | undefined> {
    if (!this.origin) return undefined;
    const secret = readSessionSecret(headers.cookie, sessionCookieName(this.origin));
    if (!secret) return undefined;
    try {
      return (await this.sessions.me(secret)).userId;
    } catch (error) {
      if (error instanceof PublicHttpError && error.getStatus() === 401) return undefined;
      throw error;
    }
  }
}
