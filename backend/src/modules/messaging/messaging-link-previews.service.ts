import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PublicHttpError } from '../../shared/public-http-error';
import { fetchPreviewResource } from './link-preview-fetch';
import { firstMessageLink, previewMetadata } from './link-preview-metadata';

@Injectable()
export class LinkPreviewFetcher {
  fetch(url: string, kind: 'html' | 'image') { return fetchPreviewResource(url, kind); }
}

interface Source { text: string; version: number }
interface CachedPreview {
  url: string; title: string; imageUrl: string | null; image?: Buffer;
  imageFailed?: boolean; expires: number;
}
export interface LinkPreview { version: number; url: string; title: string; imagePath: string | null }
const missing = () => new PublicHttpError(404, 'MESSAGE_NOT_FOUND', 'Message not found');

@Injectable()
export class MessagingLinkPreviewsService {
  private readonly cache = new Map<string, CachedPreview>();
  private readonly pending = new Map<string, Promise<CachedPreview>>();
  private readonly images = new Map<string, Promise<Buffer>>();

  constructor(private readonly database: DatabaseService, private readonly transport: LinkPreviewFetcher) {}

  private async source(actor: string, conversation: string, message: string): Promise<Source> {
    const { rows } = await this.database.pool.query<Source>(`SELECT m.text,m.version FROM messages m
      JOIN conversations c ON c.id=m.conversation_id
      WHERE m.id=$3 AND c.id=$2 AND c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.account_id=$1 AND cm.left_at IS NULL)
        AND m.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM message_hides h WHERE h.message_id=m.id AND h.account_id=$1)`, [actor,conversation,message]);
    if (!rows[0]) throw missing();
    return rows[0];
  }

  private trim() {
    let size = 0;
    for (const [key, entry] of this.cache) {
      if (entry.expires <= Date.now()) this.cache.delete(key);
      else size += (entry.image?.length ?? 0) + Buffer.byteLength(entry.title + entry.url + (entry.imageUrl ?? ''));
    }
    while (this.cache.size > 128 || size > 16*1024*1024) {
      const key = this.cache.keys().next().value;
      if (!key) break;
      const entry = this.cache.get(key)!;
      size -= (entry.image?.length ?? 0) + Buffer.byteLength(entry.title + entry.url + (entry.imageUrl ?? ''));
      this.cache.delete(key);
    }
  }

  private async entry(key: string, url: string): Promise<CachedPreview> {
    this.trim();
    const cached = this.cache.get(key);
    if (cached) { this.cache.delete(key); this.cache.set(key,cached); return cached; }
    const existing = this.pending.get(key);
    if (existing) return existing;
    if (this.pending.size >= 128) throw new PublicHttpError(503, 'PREVIEW_UNAVAILABLE', 'Preview unavailable');
    const operation = (async () => {
      let metadata: ReturnType<typeof previewMetadata> = null;
      try {
        const resource = await this.transport.fetch(url,'html');
        metadata = previewMetadata(resource.body.toString('utf8'),resource.finalUrl);
      } catch { /* negative cache */ }
      const value: CachedPreview = { url, title:metadata?.title ?? '', imageUrl:metadata?.imageUrl ?? null, expires:Date.now()+(metadata?600000:60000) };
      this.cache.set(key,value); this.trim();
      return value;
    })();
    this.pending.set(key,operation);
    try { return await operation; } finally { this.pending.delete(key); }
  }

  async preview(actor: string, conversation: string, message: string): Promise<LinkPreview | null> {
    const source = await this.source(actor,conversation,message);
    const url = firstMessageLink(source.text);
    if (!url) return null;
    const key = JSON.stringify([actor,conversation,message,source.version,url]);
    const entry = await this.entry(key,url);
    const current = await this.source(actor,conversation,message);
    if (current.version !== source.version || current.text !== source.text) throw missing();
    if (!entry.title) return null;
    return { version:source.version,url:entry.url,title:entry.title,
      imagePath:entry.imageUrl ? `/api/v1/messaging/conversations/${conversation}/messages/${message}/link-preview/image?version=${source.version}` : null };
  }

  async image(actor: string, conversation: string, message: string, version: number): Promise<Buffer> {
    const source = await this.source(actor,conversation,message);
    if (source.version !== version) throw missing();
    const url = firstMessageLink(source.text);
    if (!url) throw missing();
    const key = JSON.stringify([actor,conversation,message,source.version,url]);
    const entry = await this.entry(key,url);
    if (!entry.imageUrl || entry.imageFailed) throw missing();
    const imageUrl = entry.imageUrl;
    if (!entry.image) {
      let pending = this.images.get(key);
      if (!pending) {
        if (this.images.size >= 128) throw missing();
        pending = (async () => { try {
        const resource = await this.transport.fetch(imageUrl,'image');
        const pipeline = sharp(resource.body,{ limitInputPixels:16_000_000,failOn:'warning' });
        const meta = await pipeline.metadata();
        if (!['jpeg','png','webp'].includes(meta.format ?? '') || (meta.pages ?? 1) !== 1) throw missing();
        entry.image = await pipeline.resize({ width:640,height:360,fit:'inside',withoutEnlargement:true }).webp({quality:80}).timeout({seconds:5}).toBuffer();
        if (entry.image.length > 2*1024*1024) { entry.image=undefined; throw missing(); }
        this.trim();
        return entry.image;
      } catch { entry.imageFailed=true; throw missing(); } })();
        this.images.set(key,pending);
      }
      try { await pending; } finally { this.images.delete(key); }
    }
    const current = await this.source(actor,conversation,message);
    if (current.version !== version || current.text !== source.text) throw missing();
    if (!entry.image) throw missing();
    return entry.image;
  }
}
