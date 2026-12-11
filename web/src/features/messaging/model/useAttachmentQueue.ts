'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { uploadMessageFile, removeMessageUpload, type MessageUpload } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { attachmentFilePolicy, moveQueuedAttachment } from './attachmentQueueState';
export interface AttachmentQueueItem {
  id: string;
  file: File;
  preview?: string;
  status: 'queued' | 'uploading' | 'ready' | 'error';
  progress: number;
  issue: 'format' | 'size' | 'upload' | 'duration' | null;
  upload?: MessageUpload;
  renew?: boolean;
}
export function useAttachmentQueue(actor: string, conversation: string) {
  const { request, current } = useMessagingAccess(actor);
  const [items, setItems] = useState<AttachmentQueueItem[]>([]),
    [error, setError] = useState<'limit' | null>(null);
  const state = useRef<AttachmentQueueItem[]>([]),
    controllers = useRef(new Map<string, AbortController>()),
    urls = useRef(new Map<string, string>()),
    protectedIds = useRef(new Set<string>()),
    mounted = useRef(true),
    pumping = useRef(false);
  const update = (next: AttachmentQueueItem[]) => {
    state.current = next;
    if (mounted.current) setItems(next);
  };
  const patch = (id: string, fields: Partial<AttachmentQueueItem>) =>
    update(state.current.map((item) => (item.id === id ? { ...item, ...fields } : item)));
  const releaseUrl = (id: string) => {
    const url = urls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.current.delete(id);
  };
  const discard = useCallback(
    (id: string) => {
      void removeMessageUpload(actor, id).catch(() => {});
    },
    [actor],
  );
  const pump = async () => {
    if (pumping.current || !mounted.current) return;
    pumping.current = true;
    try {
      while (mounted.current && current() === actor) {
        const item = state.current.find((entry) => entry.status === 'queued');
        if (!item) break;
        const controller = new AbortController();
        controllers.current.set(item.id, controller);
        patch(item.id, { status: 'uploading', progress: 0, issue: null });
        try {
          const uploaded = await request(() =>
            uploadMessageFile(
              actor,
              conversation,
              item.id,
              item.file,
              controller.signal,
              (progress) => {
                if (
                  mounted.current &&
                  current() === actor &&
                  state.current.find((entry) => entry.id === item.id)?.progress !== progress
                )
                  patch(item.id, { progress });
              },
            ),
          );
          if (mounted.current && current() === actor)
            patch(item.id, { status: 'ready', upload: uploaded, progress: 100 });
        } catch (error) {
          const failure = error as { status?: number; data?: { error?: { code?: string } } };
          if (
            mounted.current &&
            current() === actor &&
            state.current.some((entry) => entry.id === item.id)
          )
            patch(item.id, { status: 'error', issue: failure.data?.error?.code === 'VOICE_TOO_LONG' ? 'duration' : 'upload', renew: failure.status === 404 });
        } finally {
          controllers.current.delete(item.id);
        }
      }
    } finally {
      pumping.current = false;
    }
  };
  useEffect(() => {
    mounted.current = true;
    const active = controllers.current,
      previews = urls.current;
    return () => {
      mounted.current = false;
      for (const controller of active.values()) controller.abort();
      for (const url of previews.values()) URL.revokeObjectURL(url);
      previews.clear();
      for (const item of state.current)
        if (!protectedIds.current.has(item.id) && item.status !== 'queued' && !active.has(item.id))
          discard(item.id);
    };
    // The queue is keyed by actor/conversation in ConversationPanel and its lifetime ends with that panel.
  }, [actor, conversation, discard]);
  return {
    items,
    error,
    clearError: () => setError(null),
    ready: items.every((item) => item.status === 'ready'),
    readyIds: () => state.current.filter((item) => item.status === 'ready').map((item) => item.id),
    lock: (ids: string[]) => {
      protectedIds.current = new Set(ids);
    },
    unlock: () => {
      protectedIds.current.clear();
    },
    add: (files: File[]) => {
      const space = 10 - state.current.length;
      setError(files.length > space ? 'limit' : null);
      const added = files.slice(0, Math.max(0, space)).map((file) => {
        const id = crypto.randomUUID(),
          policy = attachmentFilePolicy(file);
        const preview =
          !policy.issue && (policy.kind === 'image' || policy.kind === 'voice') ? URL.createObjectURL(file) : undefined;
        if (preview) urls.current.set(id, preview);
        return {
          id,
          file,
          preview,
          status: policy.issue ? 'error' : 'queued',
          progress: 0,
          issue: policy.issue,
        } as AttachmentQueueItem;
      });
      update([...state.current, ...added]);
      void pump();
    },
    remove: (id: string) => {
      if (protectedIds.current.has(id)) return;
      setError(null);
      const item = state.current.find((entry) => entry.id === id);
      if (!item) return;
      const controller = controllers.current.get(id);
      update(state.current.filter((entry) => entry.id !== id));
      releaseUrl(id);
      if (controller) controller.abort();
      else if (item.status !== 'queued') discard(id);
    },
    retry: (id: string) => {
      const item = state.current.find((entry) => entry.id === id);
      if (!item || protectedIds.current.has(id) || attachmentFilePolicy(item.file).issue) return;
      if (item.renew) {
        const next = crypto.randomUUID();
        const preview = urls.current.get(id);
        if (preview) {
          urls.current.delete(id);
          urls.current.set(next, preview);
        }
        discard(id);
        update(
          state.current.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  id: next,
                  status: 'queued',
                  issue: null,
                  progress: 0,
                  upload: undefined,
                  renew: false,
                }
              : entry,
          ),
        );
      } else patch(id, { status: 'queued', issue: null, progress: 0 });
      void pump();
    },
    move: (id: string, offset: -1 | 1) => {
      if (!protectedIds.current.size) update(moveQueuedAttachment(state.current, id, offset));
    },
    consume: (ids: string[]) => {
      const sent = new Set(ids);
      for (const id of sent) releaseUrl(id);
      update(state.current.filter((item) => !sent.has(item.id)));
      protectedIds.current.clear();
    },
    renew: (ids: string[]) => {
      const missing = new Set(ids);
      update(
        state.current.map((item) =>
          missing.has(item.id) ? { ...item, status: 'error', issue: 'upload', renew: true } : item,
        ),
      );
      protectedIds.current.clear();
    },
  };
}
