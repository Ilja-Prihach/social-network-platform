import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Put,
  Query,
  Req,
  Sse,
  SseSignal,
  UseGuards,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { SessionsService } from '../identity/sessions.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { NotificationEventsService } from './notification-events.service';
import { NotificationsGuard } from './notifications.guard';
import type { NotificationsRequest } from './notifications.guard';
import { NotificationsService } from './notifications.service';
import { notificationPage, notificationReadIds } from './notifications.validation';

@Controller('api/v1/notifications')
@UseGuards(NotificationsGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly events: NotificationEventsService,
    private readonly sessions: SessionsService,
  ) {}

  @Sse('stream', { maxPendingDataLength: 16 * 1024 })
  @Header('Cache-Control', 'private, no-store, no-transform')
  @Header('X-Accel-Buffering', 'no')
  stream(
    @Req() request: NotificationsRequest,
    @SseSignal() signal: AbortSignal,
  ): Observable<MessageEvent> {
    return this.events.open(
      request.user.userId,
      async () => {
        const current = await this.sessions.me(request.sessionSecret);
        if (current.userId !== request.user.userId)
          throw new PublicHttpError(401, 'UNAUTHENTICATED', 'Authentication is required');
      },
      signal,
    );
  }

  @Get(['', ':cursor'])
  page(
    @Req() request: NotificationsRequest,
    @Query() query: Record<string, unknown>,
    @Param('cursor') cursor?: string,
  ): ReturnType<NotificationsService['page']> {
    return this.notifications.page(request.user.userId, notificationPage(query, cursor));
  }

  @Put('mark-as-read')
  @HttpCode(204)
  async markRead(@Req() request: NotificationsRequest, @Body() body: unknown): Promise<void> {
    await this.notifications.markRead(request.user.userId, notificationReadIds(body));
  }
}
