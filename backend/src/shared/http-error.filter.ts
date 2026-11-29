import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import type { ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { PublicHttpError } from './public-http-error';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost) {
    if (error instanceof PublicHttpError) {
      this.adapterHost.httpAdapter.reply(
        host.switchToHttp().getResponse(),
        error.getResponse(),
        error.getStatus(),
      );
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const code = status >= 500 ? 'INTERNAL_ERROR' : `HTTP_${status}`;
    // Do not expose exception messages: they may contain configuration or database details.
    if (status >= 500) this.logger.error('Request failed with a server error');
    this.adapterHost.httpAdapter.reply(
      host.switchToHttp().getResponse(),
      { error: { code, message: status >= 500 ? 'Internal server error' : 'Request rejected' } },
      status,
    );
  }
}
