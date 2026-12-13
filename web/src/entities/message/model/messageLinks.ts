export interface MessageLinkPart { text: string; href: string | null }
export function messageLinks(text: string): MessageLinkPart[] {
  const parts: MessageLinkPart[] = [];
  let position = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"\u0000-\u001f]+/giu)) {
    let link = match[0].replace(/[.,;:!?]+$/, '');
    for (const [open,close] of [['(',')'],['[',']'],['{','}']])
      while (link.endsWith(close) && link.split(close).length > link.split(open).length) link=link.slice(0,-1);
    let href: string;
    try { const url=new URL(link); if (url.username || url.password) continue; href=url.href; } catch { continue; }
    if (match.index! > position) parts.push({text:text.slice(position,match.index),href:null});
    parts.push({text:link,href});
    position=match.index!+link.length;
  }
  if (position < text.length) parts.push({text:text.slice(position),href:null});
  return parts;
}
