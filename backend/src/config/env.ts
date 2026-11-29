export interface RegistrationConfig {
  webUrl: string;
  smtpUrl: string;
  from: string;
  outboxKey: string;
}

export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string;
  registration?: RegistrationConfig;
}

export function readRegistrationConfig(env: NodeJS.ProcessEnv): RegistrationConfig | undefined {
  const values = [env.PUBLIC_WEB_URL, env.SMTP_URL, env.MAIL_FROM, env.MAIL_OUTBOX_KEY];
  if (values.every((value) => value === undefined)) return undefined;
  try {
    if (values.some((value) => !value || value !== value.trim())) throw new Error();
    const web = new URL(env.PUBLIC_WEB_URL!);
    const smtp = new URL(env.SMTP_URL!);
    if (
      !['http:', 'https:'].includes(web.protocol) ||
      web.username ||
      web.password ||
      web.search ||
      web.hash ||
      web.pathname !== '/' ||
      (!['localhost', '127.0.0.1', '[::1]'].includes(web.hostname) && web.protocol !== 'https:')
    )
      throw new Error();
    if (
      !['smtp:', 'smtps:'].includes(smtp.protocol) ||
      !smtp.hostname ||
      smtp.search ||
      smtp.hash ||
      (smtp.pathname && smtp.pathname !== '/')
    )
      throw new Error();
    if (!env.MAIL_FROM!.includes('@') || /[\s<>]/.test(env.MAIL_FROM!)) throw new Error();
    const key = Buffer.from(env.MAIL_OUTBOX_KEY!, 'base64');
    if (key.length !== 32 || key.toString('base64') !== env.MAIL_OUTBOX_KEY) throw new Error();
    return {
      webUrl: web.origin,
      smtpUrl: env.SMTP_URL!,
      from: env.MAIL_FROM!,
      outboxKey: env.MAIL_OUTBOX_KEY!,
    };
  } catch {
    throw new Error(
      'Registration requires valid PUBLIC_WEB_URL, SMTP_URL, MAIL_FROM and a base64 32-byte MAIL_OUTBOX_KEY',
    );
  }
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
  const registration = readRegistrationConfig(env);
  return {
    port: Number(rawPort),
    host,
    databaseUrl: readDatabaseUrl(env),
    ...(registration ? { registration } : {}),
  };
}
