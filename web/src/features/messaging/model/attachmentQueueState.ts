export const ATTACHMENT_ACCEPT =
  '.weba,.m4a,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,.pdf,.txt,.csv,.docx,.xlsx,.pptx,.zip,.7z,.rar';
const images = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']),
  videos = new Set(['mp4', 'webm', 'mov']);
const allowed = new Set(ATTACHMENT_ACCEPT.split(',').map((value) => value.slice(1)));
export function attachmentFilePolicy(file: { name: string; size: number }) {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const kind = ['weba', 'm4a'].includes(extension) ? 'voice' : images.has(extension) ? 'image' : videos.has(extension) ? 'video' : 'file';
  const issue = !allowed.has(extension)
    ? 'format'
    : file.size < 1 || file.size > (kind === 'video' ? 100 : 20) * 1024 * 1024
      ? 'size'
      : null;
  return { kind, issue } as const;
}
export function moveQueuedAttachment<T extends { id: string }>(
  items: T[],
  id: string,
  offset: -1 | 1,
) {
  const index = items.findIndex((item) => item.id === id),
    target = index + offset;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
