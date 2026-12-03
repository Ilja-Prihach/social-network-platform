import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { PostImagesGuard } from './post-images.guard';
import type { PostImagesRequest } from './post-images.guard';
import { PostImagesService } from './post-images.service';
import type { IncomingPostImage } from './post-images.service';

@Controller('api/v1/posts/image')
@UseGuards(PostImagesGuard)
export class PostImagesController {
  constructor(private readonly images: PostImagesService) {}

  @Post()
  @UseInterceptors(FilesInterceptor('files', 10))
  upload(
    @Req() request: PostImagesRequest,
    @UploadedFiles() files?: IncomingPostImage[],
  ): ReturnType<PostImagesService['upload']> {
    return this.images.upload(request.user.userId, files);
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
