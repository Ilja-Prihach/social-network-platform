'use client';
import { useEffect, useRef } from 'react';
import { useDictionary } from 'next-intlayer';
import { messagingContent } from '@/entities/message';
import { useMessagingRealtime } from '../realtime/MessagingRealtimeProvider';
import styles from './PresenceLabel.module.scss';

export function PresenceLabel({ profileId }: { profileId: number }) {
  const { actor, state, presences, watch } = useMessagingRealtime();
  const node = useRef<HTMLSpanElement>(null),
    text = useDictionary(messagingContent);
  useEffect(() => {
    if (!actor || !node.current) return;
    if (typeof IntersectionObserver === 'undefined') return watch(profileId);
    let release: (() => void) | undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !release) release = watch(profileId);
      else if (!visible) {
        release?.();
        release = undefined;
      }
    });
    observer.observe(node.current);
    return () => {
      observer.disconnect();
      release?.();
    };
  }, [actor, profileId, watch]);
  const online = state === 'connected' ? presences[profileId] : undefined;
  return (
    <span ref={node} className={`${styles.presence} ${online === true ? styles.online : ''}`}>
      {online === true
        ? text.online.value
        : online === false
          ? text.offline.value
          : text.presenceUnknown.value}
    </span>
  );
}
