'use client';

import { useQueryClient } from '@tanstack/react-query';
import { forActor } from './messageState';

export function useMessagingAccess(actor: string) {
  const client = useQueryClient();
  const current = () => client.getQueryData<{ userId: string } | null>(['me'])?.userId;
  const request = <T>(read: () => Promise<T>) =>
    forActor(actor, current, read, () => {
      // Drop actor data immediately; reset me to unknown before discovering the new session.
      void client.cancelQueries({ queryKey: ['messaging', actor] });
      client.removeQueries({ queryKey: ['messaging', actor] });
      void client.resetQueries({ queryKey: ['me'], exact: true });
    });
  return { client, current, request };
}
