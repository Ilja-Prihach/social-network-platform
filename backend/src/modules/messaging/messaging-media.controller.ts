import { Controller, Get, Inject, Param, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SessionsService } from '../identity/sessions.service';
import { SESSION_ORIGIN } from '../identity/session-http';
import { PublicHttpError } from '../../shared/public-http-error';
import { messagingActor } from './messaging-http-access';
import { messagingId } from './messaging.validation';
import { attachmentRange } from './attachment-storage';
import { MessagingMediaService, type PrivateMedia } from './messaging-media.service';
type Response = ServerResponse & { status(code: number): void };
@Controller('api/v1/messaging')
export class MessagingMediaController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly media: MessagingMediaService,
    @Inject(SESSION_ORIGIN) private readonly origin: string | null,
  ) {}
  private async actor(req: IncomingMessage, res: Response, query: Record<string, unknown>) {
    if (
      Object.keys(query).some((key) => key !== 'viewer' && key !== 'download') ||
      (query.download !== undefined && query.download !== '1')
    )
      throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the media parameters');
    const viewer = messagingId(query.viewer);
    if (
      req.headers['x-expected-viewer'] !== undefined &&
      req.headers['x-expected-viewer'] !== viewer
    )
      throw new PublicHttpError(409, 'VIEWER_MISMATCH', 'Reload your account');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Vary', 'Cookie');
    return messagingActor(
      this.sessions,
      this.origin,
      { headers: { ...req.headers, 'x-expected-viewer': viewer } },
      res,
    );
  }
  private async stream(
    req: IncomingMessage,
    res: Response,
    media: PrivateMedia,
    download: boolean,
  ) {
    try {
      const range = attachmentRange(req.headers.range, media.size);
      const disposition = download || media.kind === 'file' ? 'attachment' : 'inline';
      const filename = encodeURIComponent(media.filename).replace(
        /['()*]/g,
        (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
      );
      res.setHeader('Content-Type', media.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${disposition}; filename="attachment.${media.filename.split('.').at(-1)}"; filename*=UTF-8''${filename}`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Accept-Ranges', 'bytes');
      res.statusCode = range ? 206 : 200;
      if (range) res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${media.size}`);
      res.setHeader('Content-Length', range ? range.end - range.start + 1 : media.size);
      if (req.method === 'HEAD') {
        await media.file.close();
        res.end();
        return;
      }
      return new StreamableFile(media.file.createReadStream(range));
    } catch (error) {
      await media.file.close();
      if (error instanceof PublicHttpError && error.getStatus() === 416)
        res.setHeader('Content-Range', `bytes */${media.size}`);
      throw error;
    }
  }
  @Get('uploads/:id/file')
  async pending(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await this.actor(req, res, query);
    return this.stream(
      req,
      res,
      await this.media.read(actor, { upload: messagingId(id) }),
      query.download === '1',
    );
  }
  @Get('conversations/:id/messages/:messageId/attachments/:attachmentId')
  async message(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Param('attachmentId') attachmentId: string,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = await this.actor(req, res, query);
    return this.stream(
      req,
      res,
      await this.media.read(actor, {
        conversation: messagingId(id),
        message: messagingId(messageId),
        attachment: messagingId(attachmentId),
      }),
      query.download === '1',
    );
  }
}
