import { Injectable, Logger, type OnModuleInit, type OnApplicationShutdown } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';

export const googleLocales = ['en', 'ru', 'fr', 'es', 'it', 'he'] as const;
export type GoogleLocale = (typeof googleLocales)[number];
export const googleHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const invalidGoogleFlow = () => new PublicHttpError(400, 'GOOGLE_FLOW_INVALID', 'Start Google sign-in again');

interface LinkProof {
  id: string;
  locale: GoogleLocale;
  sub: string;
  email: string;
  accountId: string;
  attempt: number;
}

@Injectable()
export class GoogleIntentsService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(GoogleIntentsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private cleaning?: Promise<unknown>;

  constructor(private readonly database: DatabaseService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      if (this.cleaning) return;
      this.cleaning = this.cleanup().catch(() => this.logger.error('Google OAuth cleanup failed'))
        .finally(() => { this.cleaning = undefined; });
    }, 60_000);
    this.timer.unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.cleaning;
  }

  async start(
    state: string,
    browserSecret: string,
    authorization: { codeVerifier: string; nonceHash: string },
    locale: GoogleLocale,
    previousBrowserSecret?: string,
  ): Promise<void> {
    const client = await this.database.pool.connect();
    try {
      await client.query('BEGIN');
      if (previousBrowserSecret) {
        await client.query('DELETE FROM google_oauth_intents WHERE browser_hash=$1', [googleHash(previousBrowserSecret)]);
      }
      await client.query(`INSERT INTO google_oauth_intents
        (state_hash,browser_hash,nonce_hash,code_verifier,locale) VALUES($1,$2,$3,$4,$5)`,
      [googleHash(state), googleHash(browserSecret), authorization.nonceHash, authorization.codeVerifier, locale]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async consume(state: string, browserSecret?: string): Promise<{
    id: string; locale: GoogleLocale; codeVerifier: string; nonceHash: string;
  }> {
    if (!browserSecret) throw invalidGoogleFlow();
    // Lock the matching proof; expose its old verifier only to the single winning UPDATE.
    const { rows } = await this.database.pool.query(`WITH candidate AS (
      SELECT id,code_verifier FROM google_oauth_intents
      WHERE state_hash=$1 AND browser_hash=$2 AND phase='authorization' AND expires_at>clock_timestamp()
      FOR UPDATE
    ) UPDATE google_oauth_intents AS intent
      SET phase='exchanging',consumed_at=clock_timestamp(),code_verifier=NULL
      FROM candidate WHERE intent.id=candidate.id AND intent.phase='authorization'
      AND intent.expires_at>clock_timestamp()
      RETURNING intent.id,intent.locale,candidate.code_verifier AS "codeVerifier",intent.nonce_hash AS "nonceHash"`,
    [googleHash(state), googleHash(browserSecret)]);
    if (!rows[0]) throw invalidGoogleFlow();
    return rows[0];
  }

  async readLink(browserSecret?: string): Promise<LinkProof> {
    if (!browserSecret) throw invalidGoogleFlow();
    const { rows } = await this.database.pool.query(`SELECT id,locale,google_sub AS sub,google_email AS email,
      account_id AS "accountId",link_attempts AS attempt FROM google_oauth_intents
      WHERE browser_hash=$1 AND phase='link' AND expires_at>clock_timestamp() AND link_attempts<5`,
    [googleHash(browserSecret)]);
    if (!rows[0]) throw invalidGoogleFlow();
    return rows[0];
  }

  async reserveLinkAttempt(browserSecret?: string): Promise<LinkProof> {
    if (!browserSecret) throw invalidGoogleFlow();
    const browserHash = googleHash(browserSecret);
    const { rows } = await this.database.pool.query(`UPDATE google_oauth_intents SET link_attempts=link_attempts+1
      WHERE browser_hash=$1 AND phase='link' AND expires_at>clock_timestamp() AND link_attempts<5
      RETURNING id,locale,google_sub AS sub,google_email AS email,account_id AS "accountId",link_attempts AS attempt`,
    [browserHash]);
    if (rows[0]) return rows[0];
    const exhausted = await this.database.pool.query(`SELECT 1 FROM google_oauth_intents
      WHERE browser_hash=$1 AND phase='link' AND expires_at>clock_timestamp() AND link_attempts=5`, [browserHash]);
    if (exhausted.rowCount) throw new PublicHttpError(429, 'GOOGLE_LINK_LIMIT', 'Start Google sign-in again');
    throw invalidGoogleFlow();
  }

  async cleanup(): Promise<number> {
    const result = await this.database.pool.query(`DELETE FROM google_oauth_intents WHERE id IN (
      SELECT id FROM google_oauth_intents WHERE expires_at<=clock_timestamp()
      ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    )`);
    return result.rowCount ?? 0;
  }
}
