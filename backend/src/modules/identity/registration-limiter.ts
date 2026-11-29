import { Injectable } from '@nestjs/common';
import { AuthRequestError } from './registration.validation';

interface WindowEntry {
  expiresAt: number;
  count: number;
}

@Injectable()
export class RegistrationLimiter {
  private readonly entries = new Map<string, WindowEntry>();
  private readonly capacity = 10000;
  private nextSweepAt = 0;

  // A bounded, per-process guard. A shared limiter and trusted proxy topology are deployment concerns.
  check(key: string, limit: number, now: number = Date.now()): void {
    if (now >= this.nextSweepAt) {
      for (const [entryKey, entry] of this.entries) {
        if (entry.expiresAt <= now) this.entries.delete(entryKey);
      }
      this.nextSweepAt = now + 60000;
    }
    let entry = this.entries.get(key);
    if (!entry || entry.expiresAt <= now) {
      if (!entry && this.entries.size >= this.capacity) this.reject();
      entry = { expiresAt: now + 60000, count: 0 };
      this.entries.set(key, entry);
    }
    if (entry.count >= limit) this.reject();
    entry.count++;
  }

  private reject(): never {
    throw new AuthRequestError(429, 'RATE_LIMITED', 'Too many requests. Try again later');
  }
}
