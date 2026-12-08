'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { openConversation, messagingContent } from '@/entities/message';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { showAlert } from '@/shared/ui/Alert';
import { isApiError } from '@/shared/api/types';
import { useMessagingAccess } from '../model/useMessagingAccess';
import styles from './StartConversationButton.module.scss';

export function StartConversationButton({
  actor,
  profileId,
}: {
  actor: string;
  profileId: number;
}) {
  const { request, current } = useMessagingAccess(actor);
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const locked = useRef(false),
    target = useRef<number | null>(profileId);
  useEffect(() => {
    target.current = profileId;
    return () => {
      target.current = null;
    };
  }, [profileId]);
  const open = async () => {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    try {
      const conversation = await request(() => openConversation(actor, profileId));
      if (target.current === profileId)
        router.push(
          getLocalizedUrl(
            `/messenger?conversationId=${encodeURIComponent(conversation.id)}`,
            locale,
          ),
        );
    } catch (error) {
      if (current() === actor && target.current === profileId)
        showAlert(
          isApiError(error) && error.status === 429
            ? text.rate.value
            : isApiError(error) && error.status === 404
              ? text.unavailable.value
              : text.failed.value,
          'error',
        );
    } finally {
      locked.current = false;
      setPending(false);
    }
  };
  return (
    <Button
      className={styles.button}
      variant="outline"
      disabled={pending}
      onClick={() => void open()}
    >
      <Icon iconId="message-circle-outline" width="18" height="18" />
      {pending ? text.opening.value : text.write.value}
    </Button>
  );
}
