export type NotificationRealtimeCallbacks = {
  onInvalidate: (event: 'ready' | 'changed') => void;
  onError?: (error: unknown) => void;
};
