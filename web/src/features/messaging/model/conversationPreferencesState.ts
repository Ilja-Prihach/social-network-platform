import type { ConversationSettings } from '@/entities/message';
export function isConversationMuted(settings: ConversationSettings, now: number) {
  return settings.mutedForever || (!!settings.muteUntil && Date.parse(settings.muteUntil) > now);
}
