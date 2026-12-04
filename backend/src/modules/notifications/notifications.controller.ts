import { Body, Controller, Get, HttpCode, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import { NotificationsGuard } from './notifications.guard';
import type { NotificationsRequest } from './notifications.guard';
import { NotificationsService } from './notifications.service';
import { notificationPage, notificationReadIds } from './notifications.validation';

@Controller('api/v1/notifications')
@UseGuards(NotificationsGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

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
