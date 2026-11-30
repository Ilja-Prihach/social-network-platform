import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PublicHttpError } from '../../shared/public-http-error';

const cost = 2 ** 17;
const blockSize = 8;
const parallelism = 1;
const keyLength = 64;
const saltLength = 16;
const maxMemory = 160 * 1024 * 1024;
const maxPasswordBytes = 1024;
const encodedPattern = /^scrypt\$131072\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/;

function validPassword(password: string): boolean {
  return (
    typeof password === 'string' &&
    password.length > 0 &&
    Buffer.byteLength(password, 'utf8') <= maxPasswordBytes &&
    Buffer.from(password, 'utf8').toString('utf8') === password
  );
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      { N: cost, r: blockSize, p: parallelism, maxmem: maxMemory },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

@Injectable()
export class PasswordHasher {
  private active = 0;

  private async derive(password: string, salt: Buffer): Promise<Buffer> {
    if (this.active >= 2) throw new PublicHttpError(429, 'AUTH_BUSY', 'Please try again shortly');
    this.active++;
    try {
      return await derive(password, salt);
    } finally {
      this.active--;
    }
  }

  async hash(password: string): Promise<string> {
    if (!validPassword(password))
      throw new Error('Password must be valid Unicode, nonempty and at most 1024 UTF-8 bytes');
    const salt = randomBytes(saltLength);
    const key = await this.derive(password, salt);
    return `scrypt$${cost}$${blockSize}$${parallelism}$${salt.toString('base64url')}$${key.toString('base64url')}`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    if (!validPassword(password) || typeof encoded !== 'string') return false;
    const match = encodedPattern.exec(encoded);
    if (!match || match[0] !== encoded) return false;
    const salt = Buffer.from(match[1], 'base64url');
    const expected = Buffer.from(match[2], 'base64url');
    if (salt.toString('base64url') !== match[1] || expected.toString('base64url') !== match[2])
      return false;
    const actual = await this.derive(password, salt);
    return timingSafeEqual(actual, expected);
  }
}
