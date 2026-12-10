import { baseApi } from '@/shared/api/baseApi';
import type { MessageAttachment } from '../model/types';
export interface MessageUpload {
  id: string;
  filename: string;
  size: number;
  ready: boolean;
  kind: MessageAttachment['kind'] | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
}
const root = '/api/v1/messaging';
const headers = (actor: string) => ({ 'X-Expected-Viewer': actor, 'X-CSRF-Protection': '1' });
export const removeMessageUpload = (actor: string, id: string) =>
  baseApi<{ ok: true }>(`${root}/uploads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(actor),
  });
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
export async function uploadMessageFile(
  actor: string,
  conversation: string,
  id: string,
  file: File,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<MessageUpload> {
  if (signal.aborted) throw new DOMException('Upload cancelled', 'AbortError');
  try {
    // Keep the tiny reservation request alive on cancel; its acknowledgement lets us clean up the exact reserved ID.
    const reserved = await baseApi<MessageUpload>(
      `${root}/conversations/${encodeURIComponent(conversation)}/uploads`,
      { method: 'POST', headers: headers(actor), body: { id, name: file.name, size: file.size } },
    );
    if (signal.aborted) throw new DOMException('Upload cancelled', 'AbortError');
    if (reserved.ready) {
      onProgress(100);
      return reserved;
    }
    return await new Promise<MessageUpload>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      xhr.open('PUT', `${root}/uploads/${encodeURIComponent(id)}`);
      xhr.withCredentials = true;
      xhr.responseType = 'json';
      xhr.timeout = 10 * 60 * 1000;
      for (const [key, value] of Object.entries(headers(actor))) xhr.setRequestHeader(key, value);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable)
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const result = xhr.response as MessageUpload;
          if (result?.id !== id || result.ready !== true)
            reject(new Error('Invalid upload response'));
          else resolve(result);
        } else reject({ status: xhr.status, data: xhr.response });
      };
      xhr.onerror = xhr.ontimeout = () => reject(new Error('Attachment upload failed'));
      xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
      xhr.onloadend = () => signal.removeEventListener('abort', abort);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) {
        signal.removeEventListener('abort', abort);
        reject(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      xhr.send(file);
    });
  } catch (error) {
    if (signal.aborted) await removeMessageUpload(actor, id).catch(() => {});
    throw error;
  }
}
