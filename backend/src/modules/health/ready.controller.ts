import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';

@Controller('ready')
export class ReadyController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  async getReadiness(): Promise<{ status: string }> {
    try {
      await this.database.checkConnection();
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
