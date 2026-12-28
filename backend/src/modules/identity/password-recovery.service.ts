import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { RecoveryTokens } from '../../infrastructure/mail/recovery-tokens';
import { PublicHttpError } from '../../shared/public-http-error';
import { PasswordHasher } from './password-hasher';
import { SessionsService } from './sessions.service';
import { NotificationEventsService } from '../notifications/notification-events.service';
import { invalidRecovery, type recoveryLocales } from './password-recovery.validation';

@Injectable()
export class PasswordRecoveryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tokens: RecoveryTokens,
    private readonly passwords: PasswordHasher,
    private readonly sessions: SessionsService,
    private readonly notifications: NotificationEventsService,
  ) {}
  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.database.pool.connect().catch(() => {
      throw new PublicHttpError(503, 'RECOVERY_UNAVAILABLE', 'Password recovery is unavailable');
    });
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof PublicHttpError) throw error;
      throw new PublicHttpError(503, 'RECOVERY_UNAVAILABLE', 'Password recovery is unavailable');
    } finally {
      client.release();
    }
  }
  async request(email: string, locale: (typeof recoveryLocales)[number]): Promise<void> {
    this.tokens.ensureConfigured();
    const split = email.lastIndexOf('@');
    await this.transaction(async (client) => {
      const {
        rows: [account],
      } = await client.query(
        `SELECT a.id,a.email FROM accounts a
        WHERE regexp_replace(a.email,'@[^@]*$','')=$1 AND lower(substring(a.email from '[^@]*$'))=$2
        AND a.email_verified_at IS NOT NULL AND a.blocked_at IS NULL
        AND (EXISTS(SELECT 1 FROM password_credentials c WHERE c.account_id=a.id)
          OR EXISTS(SELECT 1 FROM google_identities g WHERE g.account_id=a.id)) FOR UPDATE OF a`,
        [email.slice(0, split), email.slice(split + 1).toLowerCase()],
      );
      if (!account) return;
      const recent = await client.query(
        `SELECT 1 FROM password_recoveries WHERE account_id=$1
        AND created_at>clock_timestamp()-interval '60 seconds' LIMIT 1`,
        [account.id],
      );
      if (recent.rowCount) return;
      const mail = this.tokens.create(account.email, locale);
      await client.query(
        'UPDATE password_recoveries SET revoked_at=now() WHERE account_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL',
        [account.id],
      );
      const {
        rows: [recovery],
      } = await client.query(
        `INSERT INTO password_recoveries(account_id,email,token_hash,expires_at)
        VALUES($1,$2,$3,now()+interval '30 minutes') RETURNING id`,
        [account.id, account.email, mail.tokenHash],
      );
      await client.query(
        'INSERT INTO password_recovery_mail_outbox(recovery_id,encrypted_payload) VALUES($1,$2)',
        [recovery.id, mail.encryptedPayload],
      );
    });
  }
  async complete(code: string, password: string, presentedSecret?: string): Promise<boolean> {
    const hash = createHash('sha256').update(code).digest('hex');
    const {
      rows: [candidate],
    } = await this.database.pool.query(
      `SELECT account_id FROM password_recoveries
      WHERE token_hash=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp()`,
      [hash],
    );
    if (!candidate) throw invalidRecovery();
    const passwordHash = await this.passwords.hash(password);
    const clearCookie = await this.transaction(async (client) => {
      const {
        rows: [account],
      } = await client.query(
        `SELECT a.email,a.blocked_at,a.email_verified_at FROM accounts a
        WHERE a.id=$1 AND (EXISTS(SELECT 1 FROM password_credentials c WHERE c.account_id=a.id)
          OR EXISTS(SELECT 1 FROM google_identities g WHERE g.account_id=a.id)) FOR UPDATE OF a`,
        [candidate.account_id],
      );
      const {
        rows: [recovery],
      } = await client.query(
        `SELECT id,email FROM password_recoveries WHERE token_hash=$1 AND account_id=$2
        AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`,
        [hash, candidate.account_id],
      );
      if (
        !account ||
        !recovery ||
        account.blocked_at ||
        !account.email_verified_at ||
        account.email !== recovery.email
      )
        throw invalidRecovery();
      const own = presentedSecret
        ? await client.query('SELECT 1 FROM sessions WHERE account_id=$1 AND token_hash=$2', [
            candidate.account_id,
            createHash('sha256').update(presentedSecret).digest('hex'),
          ])
        : undefined;
      await client.query(
        `INSERT INTO password_credentials(account_id,password_hash) VALUES($1,$2)
        ON CONFLICT(account_id) DO UPDATE SET password_hash=EXCLUDED.password_hash,updated_at=now()`,
        [candidate.account_id, passwordHash],
      );
      await client.query('UPDATE password_recoveries SET consumed_at=now() WHERE id=$1', [
        recovery.id,
      ]);
      await client.query(
        'UPDATE password_recoveries SET revoked_at=now() WHERE account_id=$1 AND id<>$2 AND revoked_at IS NULL AND consumed_at IS NULL',
        [candidate.account_id, recovery.id],
      );
      await client.query(
        'UPDATE sessions SET revoked_at=coalesce(revoked_at,now()) WHERE account_id=$1',
        [candidate.account_id],
      );
      return Boolean(own?.rowCount);
    });
    this.notifications.closeAccount(candidate.account_id);
    this.sessions.revokeConnections(candidate.account_id);
    return clearCookie;
  }
}
