import { Inject, Injectable } from '@nestjs/common';
import { PublicHttpError } from '../../shared/public-http-error';
export const RECOVERY_CAPTCHA = Symbol('RECOVERY_CAPTCHA');
export interface RecoveryCaptchaConfig {
  required: boolean;
  secret?: string;
  hostname?: string;
}
@Injectable()
export class RecoveryCaptcha {
  constructor(@Inject(RECOVERY_CAPTCHA) private readonly config: RecoveryCaptchaConfig) {}
  async verify(token: string): Promise<void> {
    const unavailable = () =>
      new PublicHttpError(503, 'RECOVERY_UNAVAILABLE', 'Password recovery is unavailable');
    const rejected = () =>
      new PublicHttpError(400, 'CAPTCHA_REJECTED', 'Complete the CAPTCHA again');
    if (!this.config.required) {
      if (token) throw unavailable();
      return;
    }
    if (!this.config.secret || !this.config.hostname) throw unavailable();
    if (!token) throw rejected();
    let data: unknown;
    try {
      const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: this.config.secret, response: token }),
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!response.ok) throw unavailable();
      data = await response.json();
    } catch {
      throw unavailable();
    }
    const result = data as {
      success?: unknown;
      hostname?: unknown;
      challenge_ts?: unknown;
      'error-codes'?: unknown;
    };
    if (!result || typeof result !== 'object') throw unavailable();
    if (
      Array.isArray(result['error-codes']) &&
      result['error-codes'].some((v) =>
        ['missing-input-secret', 'invalid-input-secret'].includes(v),
      )
    )
      throw unavailable();
    const age =
      typeof result.challenge_ts === 'string' ? Date.now() - Date.parse(result.challenge_ts) : NaN;
    if (
      result.success !== true ||
      typeof result.hostname !== 'string' ||
      result.hostname.toLowerCase() !== this.config.hostname.toLowerCase() ||
      !Number.isFinite(age) ||
      age < -5000 ||
      age > 120000
    )
      throw rejected();
  }
}
