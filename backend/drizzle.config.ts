import { defineConfig } from 'drizzle-kit';
import { readDatabaseUrl } from './src/config/env';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema.ts',
  out: './migrations',
  dbCredentials: { url: readDatabaseUrl() },
});
