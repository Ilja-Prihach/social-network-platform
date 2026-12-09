interface MessageRow {
  clientHeight: number;
  getBoundingClientRect(): { top: number };
}
interface MessageViewport extends MessageRow {
  scrollTop: number;
  querySelector(selector: string): MessageRow | null;
  scrollTo(options: { top: number; behavior: 'smooth' }): void;
}

// A request survives loading its row, then is consumed. Pagination, refetches
// and highlight changes must not turn a completed request into another jump.
export function createMessageJump() {
  let pending: string | null = null;
  return {
    request(messageId: string) {
      pending = messageId;
    },
    cancel() {
      pending = null;
    },
    flush(viewport: MessageViewport) {
      if (!pending) return;
      const row = viewport.querySelector(`[data-message-row="${pending}"]`);
      if (!row) return;
      pending = null;
      viewport.scrollTo({
        top:
          viewport.scrollTop +
          row.getBoundingClientRect().top -
          viewport.getBoundingClientRect().top -
          viewport.clientHeight / 2 +
          row.clientHeight / 2,
        behavior: 'smooth',
      });
    },
  };
}
