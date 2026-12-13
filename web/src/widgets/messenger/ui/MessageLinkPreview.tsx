'use client';
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useMessageLinkPreview, useMessagePreviewImage } from '@/features/messaging';
import styles from './MessageLinkPreview.module.scss';

export function MessageLinkPreview({ actor, conversation, message, version }: {actor:string;conversation:string;message:string;version:number}) {
  const node=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(() => {
    if (!node.current) return;
    const observer=new IntersectionObserver(entries => {if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}}, {rootMargin:'100px'});
    observer.observe(node.current);
    return () => observer.disconnect();
  },[]);
  const preview=useMessageLinkPreview(actor,conversation,message,version,visible);
  const path=preview?.imagePath;
  const image=useMessagePreviewImage(actor,path);
  return <div ref={node} className={preview?styles.preview:undefined}>
    {preview && <a href={preview.url} target="_blank" rel="noopener noreferrer">
      {image && <Image src={image} alt="" width={640} height={360} unoptimized />}
      <span className={styles.domain}>{new URL(preview.url).hostname}</span>
      <strong dir="auto">{preview.title}</strong>
    </a>}
  </div>;
}
