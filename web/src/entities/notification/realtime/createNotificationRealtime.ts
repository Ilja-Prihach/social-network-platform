import type { NotificationRealtimeCallbacks } from './types';

export const startNotificationRealtime = (
  callbacks: NotificationRealtimeCallbacks,
): (() => void) => {
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let dispose: (() => void) | undefined;

  const connect = () => {
    if (stopped) return;
    const source = new EventSource('/api/v1/notifications/stream');
    const ready = () => {
      if (!stopped) callbacks.onInvalidate('ready');
    };
    const changed = () => {
      if (!stopped) callbacks.onInvalidate('changed');
    };
    const error = (event: Event) => {
      if (stopped) return;
      callbacks.onError?.(event);
      // Network reconnects are native; CLOSED HTTP failures need a bounded retry.
      if (!stopped && source.readyState === EventSource.CLOSED) {
        dispose?.();
        retry = setTimeout(connect, 5000);
      }
    };
    source.addEventListener('ready', ready);
    source.addEventListener('changed', changed);
    source.addEventListener('error', error);
    dispose = () => {
      source.removeEventListener('ready', ready);
      source.removeEventListener('changed', changed);
      source.removeEventListener('error', error);
      source.close();
    };
  };

  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    dispose?.();
  };
};
