import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { HealthModule } from '../modules/health/health.module';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { ReadyController } from '../modules/health/ready.controller';
import type { AppConfig } from '../config/env';
import { IdentityModule } from '../modules/identity/identity.module';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        HealthModule,
        DatabaseModule.register(config.databaseUrl),
        IdentityModule.register(config.registration, config.webOrigin),
      ],
      controllers: [ReadyController],
    };
  }
}
