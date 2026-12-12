'use client';
import { useEffect, useState } from 'react';
import { getMessageLinkImage } from '@/entities/message';
import { useMessagingAccess } from './useMessagingAccess';
import { beginPreviewImage, visiblePreviewImage, type PreviewImageState } from './previewImageResource';

export function useMessagePreviewImage(actor: string, path: string | null | undefined) {
  const {request,current} = useMessagingAccess(actor);
  const [image,setImage] = useState<PreviewImageState|null>(null);
  useEffect(() => {
    if (!path) return;
    return beginPreviewImage(actor,path,
      signal => request(() => getMessageLinkImage(actor,path,signal)),
      () => current() === actor,
      (value,token) => setImage(previous => value ?? (previous?.token === token ? null : previous)),
    );
  },[actor,path,request,current]);
  return visiblePreviewImage(image,actor,path);
}
