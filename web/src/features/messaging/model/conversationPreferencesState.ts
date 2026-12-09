import type { ConversationSettings, Conversation } from '@/entities/message';
export function isConversationMuted(settings: ConversationSettings, now: number) {
  return settings.mutedForever || (!!settings.muteUntil && Date.parse(settings.muteUntil) > now);
}

export function updateConversationDetail(
  cached: { value: Conversation; token: string } | undefined,
  value: Conversation,
) {
  return cached ? { ...cached, value } : undefined;
}
