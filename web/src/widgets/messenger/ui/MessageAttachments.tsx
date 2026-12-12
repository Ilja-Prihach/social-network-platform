'use client';
import { useState } from 'react';
import Image from 'next/image';
import { useDictionary, useLocale } from 'next-intlayer';
import {
  messagingContent,
  attachmentRuns,
  messageMediaUrl,
  formatAttachmentSize,
  type Message,
} from '@/entities/message';
import { VoicePlayer } from './VoicePlayer';
import { MessageDialog } from './MessageDialog';
import styles from './Messenger.module.scss';
export function MessageAttachments({ actor, message }: { actor: string; message: Message }) {
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const [selected, setSelected] = useState<string | null>(null),
    [failed, setFailed] = useState<string[]>([]);
  const files = message.attachments ?? [],
    images = files.filter((file) => file.kind === 'image');
  const current = images.find((file) => file.id === selected),
    index = images.findIndex((file) => file.id === selected);
  const source = (id: string, download = false) =>
    messageMediaUrl(actor, message.conversationId, message.id, id, download);
  if (message.deletedAt || !files.length) return null;
  return (
    <div className={styles.message_attachments}>
      {attachmentRuns(files).map((run) => {
        const file = run[0];
        if (file.kind === 'image')
          return (
            <div className={styles.media_grid} key={file.id}>
              {run.map((image) => (
                <button
                  type="button"
                  className={styles.media_image_button}
                  key={image.id}
                  onClick={() => setSelected(image.id)}
                  aria-label={`${text.openImage.value}: ${image.filename}`}
                >
                  {failed.includes(image.id) ? (
                    <span>
                      {text.attachmentUnavailable.value}
                      <br />
                      {image.filename}
                    </span>
                  ) : (
                    <Image
                      src={source(image.id)}
                      unoptimized
                      width={image.width ?? 640}
                      height={image.height ?? 480}
                      alt={image.filename}
                      className={styles.media_thumbnail}
                      onError={() =>
                        setFailed((previous) =>
                          previous.includes(image.id) ? previous : [...previous, image.id],
                        )
                      }
                    />
                  )}
                </button>
              ))}
            </div>
          );
        if (file.kind === 'voice') return <VoicePlayer key={file.id} src={source(file.id)} durationMs={file.durationMs} waveform={file.waveform} download={source(file.id, true)} />;
        if (file.kind === 'video')
          return (
            <div className={styles.media_video_card} key={file.id}>
              <video
                controls
                playsInline
                preload="metadata"
                src={source(file.id)}
                className={styles.media_video}
                aria-label={file.filename}
              />
              <a className={styles.media_download} href={source(file.id, true)} download>
                <span dir="auto">{file.filename}</span>
                <small>{text.videoUnavailable.value}</small>
              </a>
            </div>
          );
        return (
          <a
            className={styles.media_file}
            key={file.id}
            href={source(file.id, true)}
            download
            aria-label={`${text.downloadAttachment.value}: ${file.filename}`}
          >
            <span className={styles.attachment_file_icon} aria-hidden="true">
              ▤
            </span>
            <span className={styles.media_file_copy}>
              <strong dir="auto">{file.filename}</strong>
              <small>
                {formatAttachmentSize(file.size, locale)} · {text.downloadAttachment.value}
              </small>
            </span>
            <span aria-hidden="true">↓</span>
          </a>
        );
      })}
      {current && (
        <MessageDialog
          title={current.filename}
          closeLabel={text.cancelAction.value}
          onClose={() => setSelected(null)}
        >
          <div
            className={styles.media_viewer}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' && index > 0) {
                event.preventDefault();
                setSelected(images[index - 1].id);
              }
              if (event.key === 'ArrowRight' && index < images.length - 1) {
                event.preventDefault();
                setSelected(images[index + 1].id);
              }
            }}
          >
            <Image
              key={current.id}
              src={source(current.id)}
              unoptimized
              width={current.width ?? 960}
              height={current.height ?? 720}
              alt={current.filename}
              className={styles.media_full_image}
            />
            <div className={styles.media_viewer_actions}>
              <button
                className={styles.message_action}
                type="button"
                disabled={index <= 0}
                onClick={() => setSelected(images[index - 1].id)}
              >
                {text.previousAttachment.value}
              </button>
              <span>
                {index + 1} / {images.length}
              </span>
              <button
                className={styles.message_action}
                type="button"
                disabled={index >= images.length - 1}
                onClick={() => setSelected(images[index + 1].id)}
              >
                {text.nextAttachment.value}
              </button>
              <a className={styles.media_download} href={source(current.id, true)} download>
                {text.downloadAttachment.value}
              </a>
            </div>
          </div>
        </MessageDialog>
      )}
    </div>
  );
}
