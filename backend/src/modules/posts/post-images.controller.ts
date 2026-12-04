import {
  Controller,
  Body,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  SetMetadata,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { PostImagesGuard, POST_IMAGE_UPLOAD } from './post-images.guard';
import type { PostImagesRequest } from './post-images.guard';
import { PostImagesService } from './post-images.service';
import type { IncomingPostImage } from './post-images.service';
import { uploadIdPattern } from './post-image-storage';
import { PublicHttpError } from '../../shared/public-http-error';
import { validateImageRender } from './post-image-render';

function uploadIds(input: unknown): string[] {
  if (
    !Array.isArray(input) ||
    input.length > 10 ||
    input.some((id) => typeof id !== 'string' || !uploadIdPattern.test(id.toLowerCase()))
  )
    throw new PublicHttpError(400, 'INVALID_UPLOAD_IDS', 'Provide up to 10 upload IDs');
  return [...new Set((input as string[]).map((id) => id.toLowerCase()))];
}

@Controller('api/v1/posts/image')
@UseGuards(PostImagesGuard)
export class PostImagesController {
  constructor(private readonly images: PostImagesService) {}

  @Post()
  @SetMetadata(POST_IMAGE_UPLOAD, true)
  @UseInterceptors(FilesInterceptor('files', 10))
  upload(
    @Req() request: PostImagesRequest,
    @UploadedFiles() files?: IncomingPostImage[],
  ): ReturnType<PostImagesService['upload']> {
    return this.images.upload(request.user.userId, files);
  }

  @Post('render')
  @HttpCode(201)
  render(
    @Req() request: PostImagesRequest,
    @Body() body: unknown,
  ): ReturnType<PostImagesService['render']> {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new PublicHttpError(400, 'INVALID_IMAGE_RENDER', 'Check the photo settings');
    const input = body as Record<string, unknown>;
    return this.images.render(
      request.user.userId,
      uploadIds([input.uploadId])[0],
      validateImageRender(input),
    );
  }

  @Get('draft')
  draft(
    @Req() request: PostImagesRequest,
    @Query('uploadId') ids: unknown,
  ): ReturnType<PostImagesService['draft']> {
    return this.images.draft(
      request.user.userId,
      uploadIds(ids === undefined ? [] : Array.isArray(ids) ? ids : [ids]),
    );
  }

  @Post('draft')
  @HttpCode(200)
  saveDraft(
    @Req() request: PostImagesRequest,
    @Body() body: unknown,
  ): ReturnType<PostImagesService['draft']> {
    const ids =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>).uploadIds
        : undefined;
    return this.images.draft(request.user.userId, uploadIds(ids), true);
  }

  @Get(':uploadId')
  async read(
    @Req() request: PostImagesRequest,
    @Param('uploadId', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<StreamableFile> {
    const { image, stream } = await this.images.read(request.user.userId, id);
    return new StreamableFile(stream, {
      type: image.mimeType,
      length: image.fileSize,
      disposition: 'inline',
    });
  }

  @Delete(':uploadId')
  @HttpCode(204)
  remove(
    @Req() request: PostImagesRequest,
    @Param('uploadId', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<void> {
    return this.images.remove(request.user.userId, id);
  }
}
