import { Injectable } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { DatabaseService } from '../../infrastructure/database/database.service';

export interface PresenceItem {
  profileId: number;
  online: boolean;
}

interface Watch {
  profileIds: Set<number>;
  emit: (item: PresenceItem) => void;
}

@Injectable()
export class MessagingPresenceService implements OnApplicationShutdown {
  private readonly counts = new Map<number, number>();
  private readonly watchers = new Map<string, Watch>();

  constructor(private readonly database: DatabaseService) {}

  private async visible(profileIds: number[]): Promise<number[]> {
    if (!profileIds.length) return [];
    const { rows } = await this.database.pool.query<{ profileId: number }>(
      `SELECT p.public_id AS "profileId" FROM profiles p
       JOIN accounts a ON a.id=p.account_id
       WHERE p.public_id=ANY($1::int[]) AND a.email_verified_at IS NOT NULL AND a.blocked_at IS NULL`,
      [profileIds],
    );
    return rows.map((row) => row.profileId);
  }

  online(profileId: number): boolean {
    return (this.counts.get(profileId) ?? 0) > 0;
  }

  connected(profileId: number): void {
    const count = this.counts.get(profileId) ?? 0;
    this.counts.set(profileId, count + 1);
    if (!count) this.changed(profileId);
  }

  disconnected(profileId: number): void {
    const count = this.counts.get(profileId) ?? 0;
    if (count > 1) this.counts.set(profileId, count - 1);
    else if (count === 1) {
      this.counts.delete(profileId);
      this.changed(profileId);
    }
  }

  async watch(id: string, profileIds: number[], emit: Watch['emit']): Promise<PresenceItem[]> {
    const visible = await this.visible(profileIds);
    this.watchers.set(id, { profileIds: new Set(visible), emit });
    return visible.map((profileId) => ({ profileId, online: this.online(profileId) }));
  }

  unwatch(id: string): void {
    this.watchers.delete(id);
  }

  private changed(profileId: number): void {
    const interested = [...this.watchers.entries()].filter(([, watch]) =>
      watch.profileIds.has(profileId),
    );
    if (!interested.length) return;
    // Recheck public availability on transitions too; a newly blocked account is not exposed.
    void this.visible([profileId]).then((visible) => {
      if (!visible.length) return;
      for (const [id, watch] of interested) {
        if (this.watchers.get(id) === watch)
          watch.emit({ profileId, online: this.online(profileId) });
      }
    }).catch(() => { /* Fail closed when visibility cannot be established. */ });
  }

  onApplicationShutdown(): void {
    this.watchers.clear();
    this.counts.clear();
  }
}
