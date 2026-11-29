import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { RegistrationConfig } from '../../config/env';
import { REGISTRATION_CONFIG } from './registration-config';

interface VerificationMail {
  to: string;
  link: string;
}

function decodePart(value: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid encrypted mail');
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.toString('base64url') !== value) throw new Error('Invalid encrypted mail');
  return decoded;
}

@Injectable()
export class VerificationTokens {
  constructor(@Inject(REGISTRATION_CONFIG) private readonly config: RegistrationConfig | null) {}

  ensureConfigured(): void {
    if (!this.config) throw new ServiceUnavailableException();
  }

  create(email: string): { tokenHash: string; encryptedPayload: string } {
    this.ensureConfigured();
    const config = this.config!;
    const token = randomBytes(32).toString('base64url');
    const link = new URL('/email-verification', config.webUrl);
    link.searchParams.set('code', token);
    const payload: VerificationMail = { to: email, link: link.toString() };
    this.validatePayload(payload);
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.outboxKey, 'base64'), nonce);
    cipher.setAAD(Buffer.from('registration-mail:v1'));
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final(),
    ]);
    return {
      tokenHash: createHash('sha256').update(token).digest('hex'),
      encryptedPayload: [
        'v1',
        nonce.toString('base64url'),
        encrypted.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
      ].join('.'),
    };
  }

  decrypt(encryptedPayload: string): VerificationMail {
    this.ensureConfigured();
    if (typeof encryptedPayload !== 'string' || encryptedPayload.length > 8192) {
      throw new Error('Invalid encrypted mail');
    }
    const [version, noncePart, encryptedPart, tagPart, extra] = encryptedPayload.split('.');
    if (version !== 'v1' || !noncePart || !encryptedPart || !tagPart || extra !== undefined) {
      throw new Error('Invalid encrypted mail');
    }
    const nonce = decodePart(noncePart);
    const encrypted = decodePart(encryptedPart);
    const tag = decodePart(tagPart);
    if (nonce.length !== 12 || tag.length !== 16) throw new Error('Invalid encrypted mail');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(this.config!.outboxKey, 'base64'),
      nonce,
    );
    decipher.setAAD(Buffer.from('registration-mail:v1'));
    decipher.setAuthTag(tag);
    let payload: unknown;
    try {
      const cleartext = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      payload = JSON.parse(cleartext.toString('utf8'));
    } catch {
      throw new Error('Invalid encrypted mail');
    }
    this.validatePayload(payload);
    return payload;
  }

  private validatePayload(payload: unknown): asserts payload is VerificationMail {
    if (typeof payload !== 'object' || payload === null) throw new Error('Invalid encrypted mail');
    const entry = payload as { to?: unknown; link?: unknown };
    if (
      typeof entry.to !== 'string' ||
      !entry.to ||
      entry.to.length > 320 ||
      /[\r\n\0]/.test(entry.to) ||
      typeof entry.link !== 'string' ||
      entry.link.length > 4096
    ) {
      throw new Error('Invalid encrypted mail');
    }
    let link: URL;
    try {
      link = new URL(entry.link);
    } catch {
      throw new Error('Invalid encrypted mail');
    }
    const expected = new URL('/email-verification', this.config!.webUrl);
    const token = link.searchParams.get('code');
    if (
      link.origin !== expected.origin ||
      link.pathname !== expected.pathname ||
      link.username ||
      link.password ||
      link.hash ||
      [...link.searchParams].length !== 1 ||
      !token ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      Buffer.from(token, 'base64url').toString('base64url') !== token
    ) {
      throw new Error('Invalid encrypted mail');
    }
  }
}
