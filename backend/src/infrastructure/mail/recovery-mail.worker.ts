import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  BeforeApplicationShutdown,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { SendMailOptions, Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { RegistrationConfig } from '../../config/env';
import { DatabaseService } from '../database/database.service';
import { REGISTRATION_CONFIG } from './registration-config';
import { RecoveryTokens } from './recovery-tokens';

interface ClaimedMail {
  id: string;
  encrypted_payload: string;
  attempts: number;
}

@Injectable()
export class RecoveryMailWorker
  implements OnModuleInit, BeforeApplicationShutdown, OnApplicationShutdown
{
  private readonly logger = new Logger(RecoveryMailWorker.name);
  private readonly transport?: Transporter<SMTPTransport.SentMessageInfo>;
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<boolean>;
  private sendAbort?: AbortController;
  private stopping = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly tokens: RecoveryTokens,
    @Inject(REGISTRATION_CONFIG) private readonly config: RegistrationConfig | null,
  ) {
    if (config) {
      const url = new URL(config.smtpUrl);
      const hostname = url.hostname.replace(/^\[|\]$/g, '');
      const secure = url.protocol === 'smtps:';
      const loopback = ['localhost', '127.0.0.1', '::1'].includes(hostname);
      this.transport = nodemailer.createTransport({
        host: hostname,
        port: Number(url.port || (secure ? 465 : 587)),
        secure,
        requireTLS: !secure && !loopback,
        auth: url.username
          ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) }
          : undefined,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
        dnsTimeout: 5000,
        logger: false,
        debug: false,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    }
  }

  onModuleInit(): void {
    if (!this.transport) return;
    this.timer = setInterval(() => {
      void this.processOne();
    }, 2000);
    this.timer.unref();
  }

  async processOne(): Promise<boolean> {
    if (this.stopping || !this.transport || this.active) return false;
    const work = this.deliverOne();
    this.active = work;
    try {
      return await work;
    } catch {
      // Credentials, message links and driver errors must never reach application logs.
      this.logger.error('Password recovery mail processing failed');
      return false;
    } finally {
      if (this.active === work) this.active = undefined;
    }
  }

  private async deliverOne(): Promise<boolean> {
    // Autocommit claims a lease; SMTP happens after this statement, outside its transaction.
    const result = await this.database.pool.query<ClaimedMail>(`
      WITH candidate AS (
        SELECT o.id FROM password_recovery_mail_outbox o
        JOIN password_recoveries v ON v.id = o.recovery_id
        JOIN accounts a ON a.id=v.account_id
        JOIN password_credentials c ON c.account_id=a.id
        WHERE o.delivered_at IS NULL AND o.next_attempt_at <= now()
          AND (o.locked_until IS NULL OR o.locked_until < now())
          AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL AND a.email=v.email
          AND o.attempts < 10 AND v.consumed_at IS NULL AND v.revoked_at IS NULL AND v.expires_at > now()
        ORDER BY o.created_at, o.id
        LIMIT 1 FOR UPDATE OF o SKIP LOCKED
      )
      UPDATE password_recovery_mail_outbox o SET locked_until = now() + interval '60 seconds',
        attempts = o.attempts + 1
      FROM candidate WHERE o.id = candidate.id
      RETURNING o.id, o.encrypted_payload, o.attempts
    `);
    const mail = result.rows[0];
    if (!mail) return false;
    const sendAbort = new AbortController();
    this.sendAbort = sendAbort;
    try {
      if (this.stopping) throw new Error('Mail worker is stopping');
      const current = await this.database.pool.query(
        `SELECT 1 FROM password_recovery_mail_outbox o
        JOIN password_recoveries r ON r.id=o.recovery_id JOIN accounts a ON a.id=r.account_id
        JOIN password_credentials c ON c.account_id=a.id
        WHERE o.id=$1 AND o.attempts=$2 AND o.delivered_at IS NULL
          AND r.consumed_at IS NULL AND r.revoked_at IS NULL AND r.expires_at>clock_timestamp()
          AND a.email=r.email AND a.blocked_at IS NULL AND a.email_verified_at IS NOT NULL`,
        [mail.id, mail.attempts],
      );
      if (!current.rowCount) return true;
      const payload = this.tokens.decrypt(mail.encrypted_payload);
      // Nodemailer 10 supports AbortSignal; bound the full send, including active SMTP traffic.
      const message: SendMailOptions & { signal: AbortSignal } = {
        from: { address: this.config!.from, name: '' },
        to: { address: payload.to, name: '' },
        envelope: { from: this.config!.from, to: [payload.to] },
        subject: 'Reset your password',
        text: `Reset your password by opening this link:\n\n${payload.link}\n\nThis link expires in 30 minutes. If you did not request this, you can ignore this message.`,
        messageId: `<password-recovery-${mail.id}@${new URL(this.config!.webUrl).hostname}>`,
        signal: AbortSignal.any([sendAbort.signal, AbortSignal.timeout(25000)]),
      };
      const info = await this.transport!.sendMail(message);
      if (!info.accepted.length) throw new Error('Mail was not accepted');
      await this.database.pool.query(
        `UPDATE password_recovery_mail_outbox SET delivered_at = now(), locked_until = NULL
          WHERE id = $1 AND attempts = $2 AND delivered_at IS NULL`,
        [mail.id, mail.attempts],
      );
    } catch {
      this.logger.error('Password recovery mail delivery failed; a retry is scheduled');
      const delaySeconds = Math.min(3600, 10 * 2 ** Math.min(mail.attempts, 12));
      await this.database.pool.query(
        `UPDATE password_recovery_mail_outbox SET locked_until = NULL,
          next_attempt_at = now() + ($2 * interval '1 second')
          WHERE id = $1 AND attempts = $3 AND delivered_at IS NULL`,
        [mail.id, delaySeconds, mail.attempts],
      );
    } finally {
      if (this.sendAbort === sendAbort) this.sendAbort = undefined;
    }
    return true;
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.sendAbort?.abort();
    await this.active?.catch(() => undefined);
    this.transport?.close();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.beforeApplicationShutdown();
  }
}
