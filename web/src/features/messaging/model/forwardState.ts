export type ForwardAttempt = { messageId: string; conversationId: string; clientMessageId: string };
export function forwardAttempt(
  previous: ForwardAttempt | null,
  messageId: string,
  conversationId: string,
  generate: () => string,
): ForwardAttempt {
  if (previous) {
    if (previous.messageId !== messageId || previous.conversationId !== conversationId)
      throw new Error('Retry the original forward');
    return previous;
  }
  return { messageId, conversationId, clientMessageId: generate() };
}

export function availableForwardTarget(
  selected: string | null,
  items: { id: string }[],
): string | null {
  return selected && items.some((item) => item.id === selected) ? selected : null;
}
