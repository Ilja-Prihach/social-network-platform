export interface PreviewImageState {
  actor: string;
  path: string;
  src: string;
  token: symbol;
}

export function visiblePreviewImage(image: PreviewImageState | null, actor: string, path: string | null | undefined) {
  return image && path && image.actor === actor && image.path === path ? image.src : null;
}

export function beginPreviewImage(
  actor: string,
  path: string,
  load: (signal: AbortSignal) => Promise<Blob>,
  current: () => boolean,
  publish: (image: PreviewImageState | null, token: symbol) => void,
  urls: Pick<typeof URL,'createObjectURL'|'revokeObjectURL'> = URL,
) {
  const token = Symbol('preview-image');
  const abort = new AbortController();
  let stopped = false, src: string | undefined;
  void load(abort.signal).then(blob => {
    if (stopped || !current()) return;
    src = urls.createObjectURL(blob);
    publish({actor,path,src,token},token);
  }).catch(() => {
    if (!stopped) publish(null,token);
  });
  return () => {
    stopped = true;
    abort.abort();
    if (src) urls.revokeObjectURL(src);
    publish(null,token);
  };
}
