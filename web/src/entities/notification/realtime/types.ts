export type NotificationRealtimeCallbacks = {
  onInvalidate: () => void;
  onError?: (error: unknown) => void;
};
