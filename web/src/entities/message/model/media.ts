import type { Message } from './types';
const root = '/api/v1/messaging';
export function messageMediaUrl(
  actor: string,
  conversation: string,
  message: string,
  attachment: string,
  download = false,
) {
  return `${root}/conversations/${encodeURIComponent(conversation)}/messages/${encodeURIComponent(message)}/attachments/${encodeURIComponent(attachment)}?viewer=${encodeURIComponent(actor)}${download ? '&download=1' : ''}`;
}
export function pendingMediaUrl(actor: string, upload: string) {
  return `${root}/uploads/${encodeURIComponent(upload)}/file?viewer=${encodeURIComponent(actor)}`;
}
export function formatAttachmentSize(bytes: number, locale: string) {
  const divisor = bytes >= 1024 * 1024 ? 1024 * 1024 : bytes >= 1024 ? 1024 : 1;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / divisor)} ${divisor === 1 ? 'B' : divisor === 1024 ? 'KiB' : 'MiB'}`;
}
export function messagePreviewText(message: Pick<Message, 'text' | 'attachments'>, voiceLabel = 'Voice message') {
  return message.text?.trim() ? message.text : message.attachments?.[0]?.kind === 'voice' ? voiceLabel : (message.attachments?.[0]?.filename ?? '');
}

export function attachmentRuns<T extends { kind: 'image' | 'video' | 'file' | 'voice' }>(files: T[]): T[][] {
  const runs: T[][] = [];
  for (const file of files) {
    const last = runs.at(-1);
    if (file.kind === 'image' && last?.[0].kind === 'image') last.push(file);
    else runs.push([file]);
  }
  return runs;
}

export function pauseOtherVoice(active: HTMLMediaElement) {
  active.ownerDocument.querySelectorAll<HTMLMediaElement>('audio[data-messaging-voice]').forEach((node) => {
    if (node !== active) node.pause();
  });
}
