export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string;
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.DATABASE_URL;
  try {
    if (!value || value !== value.trim()) throw new Error();
    const url = new URL(value);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      url.pathname.length < 2
    ) {
      throw new Error();
    }
    return value;
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL URL with host, user and database');
  }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPort = env.PORT ?? '4000';
  if (!/^\d+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const host = env.HOST ?? '127.0.0.1';
  if (!host.trim() || host !== host.trim()) {
    throw new Error('HOST must be a non-empty hostname or address without whitespace');
  }
  return { port: Number(rawPort), host, databaseUrl: readDatabaseUrl(env) };
}
