'use client';
import { useRef } from 'react';
import Image from 'next/image';
import { useDictionary, useLocale } from 'next-intlayer';
import { messagingContent, voiceContent, pauseOtherVoice, formatAttachmentSize } from '@/entities/message';
import { ATTACHMENT_ACCEPT, type useAttachmentQueue } from '@/features/messaging';
import styles from './Messenger.module.scss';
export function AttachmentComposer({
  queue,
  lockedIds = [],
  attempt = false,
}: {
  queue: ReturnType<typeof useAttachmentQueue>;
  lockedIds?: string[];
  attempt?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null),
    text = useDictionary(messagingContent),
    voice = useDictionary(voiceContent),
    { locale } = useLocale();
  return (
    <div className={styles.attachment_composer}>
      <input
        ref={input}
        className={styles.attachment_input}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        aria-label={text.attachFiles.value}
        onChange={(event) => {
          queue.add(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
      <button
        type="button"
        className={styles.attach_button}
        aria-label={text.attachFiles.value}
        title={text.attachFiles.value}
        disabled={queue.items.length >= 10}
        onClick={() => input.current?.click()}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m21 11.5-8.3 8.3a6 6 0 0 1-8.5-8.5l8.5-8.5a4 4 0 0 1 5.7 5.7l-8.5 8.4a2 2 0 0 1-2.8-2.8l7.8-7.8" />
        </svg>
        <span className={styles.sr_only}>{text.attachFiles.value}</span>
      </button>
      {!!queue.items.length && (
        <ol className={styles.attachment_queue}>
          {queue.items.map((item, index) => {
            const locked = lockedIds.includes(item.id);
            const issue =
              item.issue === 'duration' ? voice.limit.value : item.issue === 'format'
                ? text.attachmentInvalid.value
                : item.issue === 'size'
                  ? text.attachmentSize.value
                  : text.attachmentFailed.value;
            return (
              <li key={item.id} className={styles.attachment_queued}>
                {item.preview && /\.(weba|m4a)$/i.test(item.file.name) ? (
                  <audio data-messaging-voice onPlay={(event) => pauseOtherVoice(event.currentTarget)} controls preload="none" src={item.preview} aria-label={voice.preview.value} className={styles.voice_queue_preview} />
                ) : item.preview ? (
                  <Image
                    src={item.preview}
                    unoptimized
                    width={56}
                    height={56}
                    alt={item.file.name}
                    className={styles.attachment_thumbnail}
                  />
                ) : (
                  <span className={styles.attachment_file_icon} aria-hidden="true">
                    ▤
                  </span>
                )}
                <div className={styles.attachment_queue_copy}>
                  <strong dir="auto">{/\.(weba|m4a)$/i.test(item.file.name) ? voice.message.value : item.file.name}</strong>
                  <span>{formatAttachmentSize(item.upload?.size ?? item.file.size, locale)}</span>
                  {item.status === 'uploading' ? (
                    <>
                      <progress
                        max={100}
                        value={item.progress}
                        aria-label={`${text.attachmentUploading.value} ${item.file.name}`}
                      />
                      <span role="status">
                        {text.attachmentUploading.value} {item.progress}%
                      </span>
                    </>
                  ) : (
                    <span role={item.status === 'error' ? 'alert' : 'status'}>
                      {item.status === 'ready'
                        ? text.attachmentReady.value
                        : item.status === 'error'
                          ? issue
                          : text.attachmentWaiting.value}
                    </span>
                  )}
                </div>
                <div className={styles.attachment_queue_actions}>
                  {item.status === 'error' && item.issue === 'upload' && (
                    <button
                      type="button"
                      className={styles.message_action}
                      disabled={locked}
                      onClick={() => queue.retry(item.id)}
                    >
                      {text.retry.value}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.message_action}
                    disabled={attempt || index === 0}
                    aria-label={text.attachmentEarlier.value}
                    onClick={() => queue.move(item.id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={styles.message_action}
                    disabled={attempt || index === queue.items.length - 1}
                    aria-label={text.attachmentLater.value}
                    onClick={() => queue.move(item.id, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={styles.message_action}
                    disabled={locked}
                    aria-label={`${text.removeAttachment.value}: ${item.file.name}`}
                    onClick={() => queue.remove(item.id)}
                  >
                    ×
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {queue.error && <p role="alert" className={styles.attachment_error}>{text.attachmentLimit.value}</p>}
    </div>
  );
}
