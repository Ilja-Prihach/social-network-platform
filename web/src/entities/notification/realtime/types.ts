export type NotificationRealtimeCallbacks = {
  onInvalidate: (event: 'ready' | 'changed', notificationId?: number) => void;
  onError?: (error: unknown) => void;
};
