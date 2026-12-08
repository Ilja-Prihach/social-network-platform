import { Injectable } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';

export interface MessagingHint {
  conversationId?: string;
}

/** Actor-scoped invalidation only: private content stays in authenticated HTTP reads. */
@Injectable()
export class MessagingEventsService implements OnApplicationShutdown {
  private readonly listeners = new Map<string, Set<(hint: MessagingHint) => void>>();

  changed(accountIds: string[], conversationId?: string): void {
    for (const actorId of new Set(accountIds)) {
      for (const listener of this.listeners.get(actorId) ?? []) {
        listener(conversationId ? { conversationId } : {});
      }
    }
  }

  subscribe(actorId: string, listener: (hint: MessagingHint) => void): () => void {
    const listeners = this.listeners.get(actorId) ?? new Set();
    listeners.add(listener);
    this.listeners.set(actorId, listeners);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) this.listeners.delete(actorId);
    };
  }

  onApplicationShutdown(): void {
    this.listeners.clear();
  }
}
