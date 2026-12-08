export function createReadTracker(options: {
  active: () => boolean;
  onRead: (ids: string[]) => void | boolean;
  schedule?: (callback: () => void) => ReturnType<typeof setTimeout>;
  cancel?: (timer: ReturnType<typeof setTimeout>) => void;
}) {
  const entries = new Map<string, { ratio: number; timer?: ReturnType<typeof setTimeout> }>();
  const seen = new Set<string>();
  const schedule = options.schedule ?? ((callback) => setTimeout(callback, 1000));
  const cancel = options.cancel ?? clearTimeout;
  let stopped = false;
  const check = (id: string) => {
    const entry = entries.get(id);
    if (!entry || stopped || seen.has(id)) return;
    if (entry.ratio < 0.5 || !options.active()) {
      if (entry.timer !== undefined) cancel(entry.timer);
      entry.timer = undefined;
      return;
    }
    if (entry.timer !== undefined) return;
    entry.timer = schedule(() => {
      entry.timer = undefined;
      if (!stopped && entry.ratio >= 0.5 && options.active()) {
        if (options.onRead([id]) !== false) seen.add(id);
      }
    });
  };
  return {
    intersect(id: string, ratio: number) {
      if (stopped) return;
      const entry = entries.get(id) ?? { ratio };
      entry.ratio = ratio;
      entries.set(id, entry);
      check(id);
    },
    refresh() {
      for (const id of entries.keys()) check(id);
    },
    stop() {
      stopped = true;
      for (const entry of entries.values()) if (entry.timer !== undefined) cancel(entry.timer);
      entries.clear();
      seen.clear();
    },
  };
}

export function visibleFraction(
  message: { top: number; bottom: number; height: number },
  viewport: { top: number; bottom: number; height: number },
): number {
  const denominator = Math.min(message.height, viewport.height);
  return denominator > 0
    ? Math.max(
        0,
        Math.min(
          1,
          (Math.min(message.bottom, viewport.bottom) - Math.max(message.top, viewport.top)) /
            denominator,
        ),
      )
    : 0;
}
