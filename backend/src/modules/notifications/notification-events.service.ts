import { Injectable } from '@nestjs/common';
import type { BeforeApplicationShutdown, MessageEvent } from '@nestjs/common';
import { EMPTY, Observable } from 'rxjs';
import type { Subscriber } from 'rxjs';
import { PublicHttpError } from '../../shared/public-http-error';

interface Connection {
  changed(notificationId?: number): void;
  close(): void;
}

@Injectable()
export class NotificationEventsService implements BeforeApplicationShutdown {
  private readonly connections = new Map<string, Set<Connection>>();
  private count = 0;
  private stopping = false;

  open(
    accountId: string,
    verifySession: () => Promise<void>,
    signal: AbortSignal,
  ): Observable<MessageEvent> {
    if (signal.aborted) return EMPTY;
    if (this.stopping || this.count >= 1000)
      throw new PublicHttpError(
        503,
        'NOTIFICATION_STREAM_BUSY',
        'Notification stream is unavailable',
      );
    const group = this.connections.get(accountId) ?? new Set<Connection>();
    if (group.size >= 10)
      throw new PublicHttpError(429, 'NOTIFICATION_STREAM_LIMIT', 'Too many notification streams');

    let subscriber: Subscriber<MessageEvent> | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let closed = false;
    let checking = false;
    let ready = false;
    const connection: Connection = {
      changed: (notificationId) => {
        if (!ready || closed) return;
        subscriber?.next({
          type: 'changed',
          data: notificationId === undefined ? {} : { notificationId },
        });
      },
      close: () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        signal.removeEventListener('abort', connection.close);
        group.delete(connection);
        if (!group.size) this.connections.delete(accountId);
        this.count--;
        subscriber?.complete();
      },
    };
    group.add(connection);
    this.connections.set(accountId, group);
    this.count++;
    // Also releases a reservation if the client leaves before Nest subscribes to the Observable.
    signal.addEventListener('abort', connection.close, { once: true });
    return new Observable<MessageEvent>((sink) => {
      if (closed) {
        sink.complete();
        return;
      }
      subscriber = sink;
      // Registration precedes this final read; no events leave before it succeeds.
      void verifySession().then(
        () => {
          if (closed) return;
          ready = true;
          sink.next({ type: 'ready', data: {}, retry: 5000 });
          timer = setInterval(() => {
            if (checking || closed) return;
            checking = true;
            void verifySession()
              .then(
                () => {
                  if (!closed) sink.next({ comment: 'keep-alive' });
                },
                () => connection.close(),
              )
              .finally(() => {
                checking = false;
              });
            // Stay safely below the web proxy's 30-second idle timeout.
          }, 15_000);
          timer.unref();
        },
        () => connection.close(),
      );
      return connection.close;
    });
  }

  changed(accountId: string, notificationId?: number): void {
    for (const connection of this.connections.get(accountId) ?? [])
      connection.changed(notificationId);
  }

  closeAccount(accountId: string): void {
    for (const connection of [...(this.connections.get(accountId) ?? [])]) connection.close();
  }

  beforeApplicationShutdown(): void {
    this.stopping = true;
    for (const group of this.connections.values())
      for (const connection of group) connection.close();
  }
}
