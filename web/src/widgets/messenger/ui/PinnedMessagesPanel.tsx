'use client';
import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { messagingContent, voiceContent, messagePreviewText } from '@/entities/message';
import { type useMessagePins } from '@/features/messaging';
import { MessageDialog } from './MessageDialog';
import styles from './Messenger.module.scss';
export function PinnedMessagesPanel({
  pins,
  onJump,
}: {
  pins: ReturnType<typeof useMessagePins>;
  onJump: (id: string) => void;
}) {
  const voiceText = useDictionary(voiceContent);
  const text = useDictionary(messagingContent),
    [open, setOpen] = useState(false);
  const first = pins.items[0];
  const select = (id: string) => {
    setOpen(false);
    onJump(id);
  };
  return (
    <>
      {(first || pins.isError) && (
        <aside className={styles.pinned_bar} aria-label={text.pinnedMessages.value}>
          {first && (
            <button
              type="button"
              className={styles.pinned_preview}
              onClick={() => select(first.id)}
            >
              <strong>📌 {text.pinnedMessages.value}</strong>
              <span className={styles.pinned_preview_text} dir="auto">
                {messagePreviewText(first, voiceText.message.value)}
              </span>
            </button>
          )}
          {first && (
            <button
              className={styles.message_action}
              type="button"
              onClick={() => setOpen(true)}
              aria-label={text.pinnedMessages.value}
            >
              {pins.items.length}
              {pins.hasNextPage ? '+' : ''} ☰
            </button>
          )}
          {pins.isError && (
            <button
              type="button"
              className={styles.message_action}
              onClick={() => void pins.refetch()}
            >
              {text.retry.value}
            </button>
          )}
        </aside>
      )}
      {open && (
        <MessageDialog
          title={text.pinnedMessages.value}
          closeLabel={text.cancelAction.value}
          onClose={() => setOpen(false)}
        >
          {(pins.isError || !!pins.actionError) && <p role="alert">{text.actionFailed.value}</p>}
          {pins.isLoading && <p role="status">{text.loading.value}</p>}
          <div className={styles.dialog_list}>
            {!pins.items.length && !pins.isLoading && !pins.isError && (
              <p>{text.noPinnedMessages.value}</p>
            )}
            {pins.items.map((message) => (
              <div className={styles.pinned_item} key={message.id}>
                <button
                  type="button"
                  className={styles.pinned_text}
                  onClick={() => select(message.id)}
                  dir="auto"
                >
                  {messagePreviewText(message, voiceText.message.value)}
                </button>
                <button
                  className={styles.message_action}
                  type="button"
                  disabled={pins.pendingId !== null}
                  aria-label={text.unpinMessage.value}
                  onClick={() => void pins.set(message.id, false)}
                >
                  ×
                </button>
              </div>
            ))}
            {pins.isError && (
              <button
                className={styles.message_action}
                type="button"
                onClick={() => void pins.refetch()}
              >
                {text.retry.value}
              </button>
            )}
            {pins.hasNextPage && (
              <button
                className={styles.message_action}
                type="button"
                disabled={pins.isFetching}
                onClick={() => void pins.fetchNextPage()}
              >
                {text.morePinnedMessages.value}
              </button>
            )}
          </div>
        </MessageDialog>
      )}
    </>
  );
}
