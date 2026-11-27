import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readDatabaseUrl } from '../../config/env';

async function main(): Promise<void> {
  const databaseUrl = readDatabaseUrl();
  // This path works for both npm workspace commands and direct compiled entrypoint calls.
  const migrationsFolder = resolve(__dirname, '../../../../migrations');
  const journalPath = resolve(migrationsFolder, 'meta/_journal.json');
  const hasSql =
    existsSync(migrationsFolder) &&
    readdirSync(migrationsFolder).some((file) => file.endsWith('.sql'));
  if (!existsSync(journalPath) && hasSql) {
    throw new Error('Migration SQL exists without a journal');
  }
  const journal: { entries?: unknown } = existsSync(journalPath)
    ? JSON.parse(readFileSync(journalPath, 'utf8'))
    : { entries: [] };
  if (!Array.isArray(journal.entries)) throw new Error('Invalid migration journal');
  if (journal.entries.length === 0 && hasSql)
    throw new Error('Migration SQL is missing from the journal');
  if (journal.entries.length === 0) {
    console.log('No migrations yet. Generate the first migration after defining product tables.');
    return;
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 5000 });
  pool.on('error', () => console.error('Migration database connection failed'));
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
    console.log('Database migrations completed');
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error('Database migration failed. Check configuration and database availability.');
  process.exitCode = 1;
});
