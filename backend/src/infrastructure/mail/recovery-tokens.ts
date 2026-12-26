import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { RegistrationConfig } from '../../config/env';
import { REGISTRATION_CONFIG } from './registration-config';
import { PublicHttpError } from '../../shared/public-http-error';
import {
  recoveryLocales,
  validRecoveryCode,
} from '../../modules/identity/password-recovery.validation';

export interface RecoveryMail {
  to: string;
  link: string;
}
const aad = Buffer.from('password-recovery-mail:v1');
@Injectable()
export class RecoveryTokens {
  constructor(@Inject(REGISTRATION_CONFIG) private readonly config: RegistrationConfig | null) {}
  ensureConfigured(): RegistrationConfig {
    if (!this.config)
      throw new PublicHttpError(503, 'RECOVERY_UNAVAILABLE', 'Password recovery is unavailable');
    return this.config;
  }
  create(email: string, locale: (typeof recoveryLocales)[number]) {
    const config = this.ensureConfigured();
    const code = randomBytes(32).toString('base64url');
    const link = new URL(`/${locale}/create-password`, config.webUrl);
    link.searchParams.set('code', code);
    const payload = { to: email, link: link.toString() };
    this.validate(payload);
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.outboxKey, 'base64'), nonce);
    cipher.setAAD(aad);
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final(),
    ]);
    return {
      tokenHash: createHash('sha256').update(code).digest('hex'),
      encryptedPayload: [
        'v1',
        nonce.toString('base64url'),
        encrypted.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
      ].join('.'),
    };
  }
  decrypt(value: string): RecoveryMail {
    const config = this.ensureConfigured();
    if (typeof value !== 'string' || value.length > 8192) throw new Error('Invalid recovery mail');
    const [version, n, e, t, extra] = value.split('.');
    if (version !== 'v1' || !n || !e || !t || extra !== undefined)
      throw new Error('Invalid recovery mail');
    const decode = (part: string) => {
      const bytes = Buffer.from(part, 'base64url');
      if (!/^[A-Za-z0-9_-]+$/.test(part) || bytes.toString('base64url') !== part)
        throw new Error('Invalid recovery mail');
      return bytes;
    };
    const nonce = decode(n),
      tag = decode(t);
    if (nonce.length !== 12 || tag.length !== 16) throw new Error('Invalid recovery mail');
    const cipher = createDecipheriv('aes-256-gcm', Buffer.from(config.outboxKey, 'base64'), nonce);
    cipher.setAAD(aad);
    cipher.setAuthTag(tag);
    const payload: unknown = JSON.parse(
      Buffer.concat([cipher.update(decode(e)), cipher.final()]).toString('utf8'),
    );
    this.validate(payload);
    return payload;
  }
  private validate(value: unknown): asserts value is RecoveryMail {
    if (!value || typeof value !== 'object') throw new Error('Invalid recovery mail');
    const p = value as RecoveryMail;
    if (
      typeof p.to !== 'string' ||
      !p.to ||
      p.to.length > 320 ||
      /[\r\n\0]/.test(p.to) ||
      typeof p.link !== 'string' ||
      p.link.length > 4096
    )
      throw new Error('Invalid recovery mail');
    const link = new URL(p.link);
    const locale = link.pathname.split('/')[1];
    if (
      link.origin !== new URL(this.ensureConfigured().webUrl).origin ||
      link.username ||
      link.password ||
      link.hash ||
      !recoveryLocales.includes(locale as (typeof recoveryLocales)[number]) ||
      link.pathname !== `/${locale}/create-password` ||
      [...link.searchParams].length !== 1 ||
      !validRecoveryCode(link.searchParams.get('code'))
    )
      throw new Error('Invalid recovery mail');
  }
}
