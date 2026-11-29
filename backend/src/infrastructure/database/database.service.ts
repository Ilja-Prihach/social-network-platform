import { Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  readonly pool: Pool;
  readonly db: NodePgDatabase<typeof schema>;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 5,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
      idleTimeoutMillis: 10000,
      application_name: 'social-network-backend',
    });
    // Idle connections can fail between requests; do not let their error event crash Node.
    this.pool.on('error', () => this.logger.error('An idle database connection failed'));
    this.db = drizzle({ client: this.pool, schema });
  }

  async checkConnection(): Promise<void> {
    const client = await this.pool.connect();
    let failed = false;
    try {
      await client.query('SELECT 1');
    } catch {
      failed = true;
      throw new Error('Database readiness check failed');
    } finally {
      // Discard a failed or timed-out connection instead of returning it to the pool.
      client.release(failed);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
