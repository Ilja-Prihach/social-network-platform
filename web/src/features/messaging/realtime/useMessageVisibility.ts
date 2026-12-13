'use client';
import { useEffect } from 'react';
import type { Message } from '@/entities/message';
import { createReadTracker, visibleFraction } from './readTracker';
import { useMessagingRealtime } from './MessagingRealtimeProvider';

export function useMessageVisibility(
  actor: string,
  conversationId: string,
  profileId: number,
  messages: Message[],
  viewport: HTMLDivElement | null,
) {
  const { read, identityReady, actor: currentActor } = useMessagingRealtime();
  const ids = messages
    .filter(
      (message) => message.authorProfileId !== profileId && !(message.myReadAt??message.readAt) && !message.deletedAt,
    )
    .map((message) => message.id)
    .join(',');
  useEffect(() => {
    if (
      !identityReady ||
      actor !== currentActor ||
      !viewport ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const root = viewport;
    const visible = new Set<HTMLElement>();
    const nodes = new Map<string, HTMLElement>();
    const fraction = (node: HTMLElement) => {
      const bounds = root.getBoundingClientRect();
      const visual = window.visualViewport;
      const top = Math.max(bounds.top, visual?.offsetTop ?? 0);
      const bottom = Math.min(
        bounds.bottom,
        visual ? visual.offsetTop + visual.height : window.innerHeight,
      );
      return visibleFraction(node.getBoundingClientRect(), {
        top,
        bottom,
        height: Math.max(0, bottom - top),
      });
    };
    const tracker = createReadTracker({
      active: () => document.visibilityState === 'visible' && document.hasFocus(),
      onRead: (values) => {
        const current = values.filter((id) => {
          const node = nodes.get(id);
          return !!node && fraction(node) >= 0.5;
        });
        if (current.length) read(current);
        return current.length === values.length;
      },
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (id) {
            const node = entry.target as HTMLElement;
            if (entry.isIntersecting) visible.add(node);
            else visible.delete(node);
            tracker.intersect(id, entry.isIntersecting ? fraction(node) : 0);
          }
        }
      },
      { root: viewport, threshold: [0, 0.5, 1] },
    );
    const incomingIds = new Set(ids.split(','));
    for (const node of viewport.querySelectorAll<HTMLElement>('[data-message-id]'))
      if (incomingIds.has(node.dataset.messageId ?? '')) {
        nodes.set(node.dataset.messageId!, node);
        observer.observe(node);
      }
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const node of visible) {
          const id = node.dataset.messageId;
          if (id) tracker.intersect(id, fraction(node));
        }
      });
    };
    root.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    const refresh = () => tracker.refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('blur', refresh);
    return () => {
      tracker.stop();
      cancelAnimationFrame(frame);
      root.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('blur', refresh);
    };
  }, [actor, currentActor, conversationId, ids, identityReady, read, viewport]);
}
