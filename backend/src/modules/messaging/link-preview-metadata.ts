import { assertPreviewUrl } from './link-preview-policy';

export function firstMessageLink(text: string): string | null {
  const found = text.match(/https?:\/\/[^\s<>"\u0000-\u001f]+/iu)?.[0];
  if (!found) return null;
  let link = found.replace(/[.,;:!?]+$/, '');
  for (const [open, close] of [['(',')'],['[',']'],['{','}']]) {
    while (link.endsWith(close) && link.split(close).length > link.split(open).length) link = link.slice(0, -1);
  }
  try { return assertPreviewUrl(link).href; } catch { return null; }
}

function entities(text: string) {
  const names: Record<string,string> = { amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' ' };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (original, entity: string) => {
    if (!entity.startsWith('#')) return names[entity.toLowerCase()] ?? original;
    const number = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2),16) : Number(entity.slice(1));
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : '';
  });
}

export function previewMetadata(html: string, finalUrl: string): { title: string; imageUrl: string | null } | null {
  if (Buffer.byteLength(html) > 512*1024) return null;
  const tags = /<!--[\s\S]*?(?:-->|$)|<\s*(\/?)\s*([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let raw: string | null = null, title = '', ogTitle = '', image = '', count = 0;
  for (const match of html.matchAll(tags)) {
    if (++count > 4096) break;
    if (!match[2]) continue;
    const name = match[2].toLowerCase(), closing = !!match[1];
    if (raw) { if (closing && name === raw) raw = null; continue; }
    if (!closing && ['script','style','textarea'].includes(name)) { raw = name; continue; }
    if (closing) continue;
    if (name === 'title' && !title) {
      const start = match.index! + match[0].length;
      const end = html.toLowerCase().indexOf('</title', start);
      if (end >= start && end - start <= 8192) title = html.slice(start, end).replace(/<[^>]*>/g, '');
    }
    if (name !== 'meta') continue;
    const attrs: Record<string,string> = {};
    const attributes = /([^\s=/'"<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s'"=<>`]+)))?/g;
    for (const attribute of match[3].matchAll(attributes)) attrs[attribute[1].toLowerCase()] ??= entities(attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
    const property = (attrs.property ?? attrs.name ?? '').toLowerCase();
    if (property === 'og:title' && !ogTitle) ogTitle = attrs.content ?? '';
    if (property === 'og:image' && !image) image = attrs.content ?? '';
  }
  const cleanTitle = Array.from(entities(ogTitle || title).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g,' ').trim()).slice(0,200).join('');
  let imageUrl: string | null = null;
  try { if (image) imageUrl = assertPreviewUrl(new URL(image, finalUrl).href).href; } catch { /* title-only fallback */ }
  return cleanTitle || imageUrl ? { title: cleanTitle || new URL(finalUrl).hostname, imageUrl } : null;
}
