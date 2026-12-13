import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import { SessionsService } from '../identity/sessions.service';
import { RegistrationLimiter } from '../identity/registration-limiter';
import { SESSION_ORIGIN } from '../identity/session-http';
import { messagingActor, type MessagingHttpRequest, type MessagingHttpResponse } from './messaging-http-access';
import { messageFields, messagingId } from './messaging.validation';
import { PublicHttpError } from '../../shared/public-http-error';
import { MessagingLinkPreviewsService } from './messaging-link-previews.service';

type BinaryResponse = MessagingHttpResponse & { end: (body: Buffer) => void };
@Controller('api/v1/messaging/conversations/:id/messages/:messageId/link-preview')
export class MessagingLinkPreviewsController {
  constructor(private readonly previews: MessagingLinkPreviewsService, private readonly sessions: SessionsService,
    private readonly limiter: RegistrationLimiter, @Inject(SESSION_ORIGIN) private readonly origin: string | null) {}

  private async actor(request: MessagingHttpRequest, response: MessagingHttpResponse) {
    const actor = await messagingActor(this.sessions,this.origin,request,response);
    this.limiter.check(`messaging:preview:${actor}`,30);
    return actor;
  }

  @Get()
  async preview(@Req() request: MessagingHttpRequest, @Res({passthrough:true}) response: BinaryResponse,
    @Param('id') id: string, @Param('messageId') message: string, @Query() query: Record<string,unknown>) {
    const actor = await this.actor(request,response);
    messageFields(query,[]);
    const preview = await this.previews.preview(actor,messagingId(id),messagingId(message));
    if (preview === null) {
      response.setHeader('Content-Type','application/json');
      response.end(Buffer.from('null'));
      return;
    }
    return preview;
  }

  @Get('image')
  async image(@Req() request: MessagingHttpRequest, @Res() response: BinaryResponse,
    @Param('id') id: string, @Param('messageId') message: string, @Query() query: Record<string,unknown>) {
    const actor = await this.actor(request,response);
    messageFields(query,['version']);
    if (typeof query.version !== 'string' || !/^(?:0|[1-9]\d{0,9})$/.test(query.version) || Number(query.version)>2147483647)
      throw new PublicHttpError(400,'VALIDATION_ERROR','Check the messaging parameters');
    const image = await this.previews.image(actor,messagingId(id),messagingId(message),Number(query.version));
    response.setHeader('Content-Type','image/webp');
    response.setHeader('Content-Length',String(image.length));
    response.end(image);
  }
}
