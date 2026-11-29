import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { DatabaseService } from './database.service';

@Module({})
export class DatabaseModule {
  static register(databaseUrl: string): DynamicModule {
    return {
      global: true,
      module: DatabaseModule,
      providers: [{ provide: DatabaseService, useFactory: () => new DatabaseService(databaseUrl) }],
      exports: [DatabaseService],
    };
  }
}
