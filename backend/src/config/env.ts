import { readPushConfig, type PushConfig } from './push-config';
import { isAbsolute, resolve } from 'node:path';
import { readGoogleOAuthConfig, type GoogleOAuthConfig } from './google-oauth-config';

export interface RegistrationConfig {
  webUrl: string;
  smtpUrl: string;
  from: string;
  outboxKey: string;
}

export interface AppConfig {
  googleOAuth?: GoogleOAuthConfig;
  recoveryCaptcha?: { required: boolean; secret?: string; hostname?: string };
  push?: PushConfig;
  port: number;
  host: string;
  databaseUrl: string;
  registration?: RegistrationConfig;
  webOrigin?: string;
  postImagesDirectory?: string;
}

export function readPostImagesDirectory(env: NodeJS.ProcessEnv): string {
  const directory = env.POST_IMAGES_DIRECTORY;
  if (directory === undefined) return resolve(__dirname, '../../../var/post-images');
  if (
    !directory ||
    directory !== directory.trim() ||
    directory.includes('\0') ||
    !isAbsolute(directory)
  )
    throw new Error('POST_IMAGES_DIRECTORY must be an absolute directory path');
  return resolve(directory);
}

export function readWebOrigin(env: NodeJS.ProcessEnv): string | undefined {
  if (env.PUBLIC_WEB_URL === undefined) return undefined;
  try {
    const value = env.PUBLIC_WEB_URL;
    const web = new URL(value);
    if (
      !value ||
      value !== value.trim() ||
      !['http:', 'https:'].includes(web.protocol) ||
      web.username ||
      web.password ||
      web.search ||
      web.hash ||
      web.pathname !== '/' ||
      (!['localhost', '127.0.0.1', '[::1]'].includes(web.hostname) && web.protocol !== 'https:')
    )
      throw new Error();
    return web.origin;
  } catch {
    throw new Error(
      'PUBLIC_WEB_URL must be a root HTTPS origin (HTTP is allowed only on loopback)',
    );
  }
}

export function readRegistrationConfig(env: NodeJS.ProcessEnv): RegistrationConfig | undefined {
  const mailValues = [env.SMTP_URL, env.MAIL_FROM, env.MAIL_OUTBOX_KEY];
  try {
    const webOrigin = readWebOrigin(env);
    if (mailValues.every((value) => value === undefined)) return undefined;
    if (!webOrigin || mailValues.some((value) => !value || value !== value.trim()))
      throw new Error();
    const smtp = new URL(env.SMTP_URL!);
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
      webUrl: webOrigin,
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
  const push = readPushConfig(env);
  const registration = readRegistrationConfig(env);
  const webOrigin = readWebOrigin(env);
  const googleOAuth = readGoogleOAuthConfig(env, webOrigin);
  return {
    port: Number(rawPort),
    host,
    databaseUrl: readDatabaseUrl(env),
    ...(googleOAuth ? { googleOAuth } : {}),
    ...(env.RECAPTCHA_SECRET_KEY || env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY
      ? {
          recoveryCaptcha: {
            required: true,
            ...(env.RECAPTCHA_SECRET_KEY ? { secret: env.RECAPTCHA_SECRET_KEY } : {}),
            ...(webOrigin ? { hostname: new URL(webOrigin).hostname } : {}),
          },
        }
      : {}),
    postImagesDirectory: readPostImagesDirectory(env),
    ...(push ? { push } : {}),
    ...(registration ? { registration } : {}),
    ...(webOrigin ? { webOrigin } : {}),
  };
}
