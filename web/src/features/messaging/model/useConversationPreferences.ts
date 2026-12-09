'use client';
import { useRef, useState } from 'react';
import {
  updateConversationPreferences,
  type ConversationPreferenceUpdate,
  type Conversation,
} from '@/entities/message';
import { updateConversationDetail } from './conversationPreferencesState';
import { useMessagingAccess } from './useMessagingAccess';
export function useConversationPreferences(actor: string) {
  const { client, current, request } = useMessagingAccess(actor);
  const locked = useRef(false),
    [pending, setPending] = useState(false);
  return {
    pending,
    update: async (id: string, settings: ConversationPreferenceUpdate) => {
      if (locked.current) return false;
      locked.current = true;
      setPending(true);
      try {
        const result = await request(() => updateConversationPreferences(actor, id, settings));
        if (current() !== actor) return false;
        await client.cancelQueries({ queryKey: ['messaging', actor, 'detail', id], exact: true });
        if (current() !== actor) return false;
        client.setQueryData<{ value: Conversation; token: string }>(
          ['messaging', actor, 'detail', id],
          (cached) => updateConversationDetail(cached, result),
        );
        await client.invalidateQueries({ queryKey: ['messaging', actor] });
        return current() === actor;
      } finally {
        locked.current = false;
        setPending(false);
      }
    },
  };
}
