import 'reflect-metadata';
import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpErrorFilter } from '../shared/http-error.filter';
import { readConfig } from '../config/env';
import type { AppConfig } from '../config/env';

export async function createApp(config: AppConfig = readConfig()) {
  const app = await NestFactory.create(AppModule.register(config), new ExpressAdapter());
  app.useGlobalFilters(new HttpErrorFilter(app.get(HttpAdapterHost)));
  return app;
}
