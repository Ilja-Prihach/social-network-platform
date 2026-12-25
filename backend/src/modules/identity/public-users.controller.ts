import { Controller, Get, Header } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';

@Controller('api/v1/public-user')
export class PublicUsersController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async count(): Promise<{ totalCount: number }> {
    const { rows: [row] } = await this.database.pool.query<{ totalCount: number }>(
      `SELECT count(*)::int AS "totalCount" FROM accounts a
       JOIN profiles p ON p.account_id=a.id
       WHERE a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`,
    );
    return { totalCount: row.totalCount };
  }
}
