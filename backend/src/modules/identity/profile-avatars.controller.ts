import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  SetMetadata,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { POST_IMAGE_UPLOAD, PostImagesGuard } from '../posts/post-images.guard';
import type { PostImagesRequest } from '../posts/post-images.guard';
import { ProfileAvatarsService } from './profile-avatars.service';
import type { IncomingProfileAvatar } from './profile-avatars.service';

@Controller('api/v1/users/profile/avatar')
export class ProfileAvatarsController {
  constructor(private readonly avatars: ProfileAvatarsService) {}

  @Post()
  @UseGuards(PostImagesGuard)
  @SetMetadata(POST_IMAGE_UPLOAD, true)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
    }),
  )
  upload(
    @Req() request: PostImagesRequest,
    @UploadedFile() file?: IncomingProfileAvatar,
  ): ReturnType<ProfileAvatarsService['upload']> {
    return this.avatars.upload(request.user.userId, file);
  }

  @Delete()
  @HttpCode(204)
  @UseGuards(PostImagesGuard)
  remove(@Req() request: PostImagesRequest): Promise<void> {
    return this.avatars.remove(request.user.userId);
  }

  @Get(':uploadId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async read(
    @Param('uploadId', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<StreamableFile> {
    const { image, stream } = await this.avatars.read(id);
    return new StreamableFile(stream, {
      type: image.mimeType,
      length: image.fileSize,
      disposition: 'inline',
    });
  }
}
