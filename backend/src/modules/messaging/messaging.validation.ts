import { PublicHttpError } from '../../shared/public-http-error';
import type { MessageCursor } from './messaging.types';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const invalid = () =>
  new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the messaging parameters');

export function messagingId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw invalid();
  return value.toLowerCase();
}

export function directRecipient(body: unknown): number {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const fields = body as Record<string, unknown>;
  if (
    Object.keys(fields).length !== 1 ||
    !Number.isSafeInteger(fields.profileId) ||
    (fields.profileId as number) < 1 ||
    (fields.profileId as number) > 2147483647
  )
    throw invalid();
  return fields.profileId as number;
}

export function messageText(value: unknown,allowEmpty=false): string {
  if (
    typeof value !== 'string' ||
    (!allowEmpty&&!value.trim()) ||
    Array.from(value).length > 10_000 ||
    value.includes('\0') ||
    /[\uD800-\uDFFF]/u.test(value)
  )
    throw invalid();
  return value;
}

export function messageAttachmentIds(value:unknown):string[]{
 if(!Array.isArray(value)||value.length>10)throw invalid();
 const ids=value.map(messagingId);if(new Set(ids).size!==ids.length)throw invalid();return ids;
}
export function newMessage(body:unknown):{clientMessageId:string;text:string;replyToId?:string;attachmentIds:string[]} {
 const fields=messageFields(body,['clientMessageId','text'],['replyToId','attachmentIds']);
 const attachmentIds=messageAttachmentIds(fields.attachmentIds===undefined?[]:fields.attachmentIds);
 return {clientMessageId:messagingId(fields.clientMessageId),text:messageText(fields.text,attachmentIds.length>0),attachmentIds,...(fields.replyToId===undefined?{}:{replyToId:messagingId(fields.replyToId)})};
}

export function messageFields(body:unknown,required:string[],optional:string[]=[]):Record<string,unknown>{
  if(!body||typeof body!=='object'||Array.isArray(body))throw invalid();
  const fields=body as Record<string,unknown>;
  if(required.some(key=>!(key in fields))||Object.keys(fields).some(key=>![...required,...optional].includes(key)))throw invalid();
  return fields;
}
export function forwardedMessage(body:unknown){
  const fields=messageFields(body,['messageId','clientMessageId']);
  return {messageId:messagingId(fields.messageId),clientMessageId:messagingId(fields.clientMessageId)};
}
// Native Unicode string properties include complete RGI sequences (ZWJ, flags and modifiers).
const emojiPattern=new RegExp('^\\p{RGI_Emoji}$','v');
export function messageEmoji(value:unknown):string{
  if(typeof value!=='string'||value.length>128)throw invalid();
  let normalized=value.normalize('NFC');
  if(!emojiPattern.test(normalized)&&emojiPattern.test(normalized+'\uFE0F'))normalized+='\uFE0F';
  if(!emojiPattern.test(normalized))throw invalid();
  return normalized;
}
export function reactionBody(body:unknown):string{return messageEmoji(messageFields(body,['emoji']).emoji);}
export function contextQuery(query:Record<string,unknown>,scope:string):{direction:'older'|'newer';position:string;id:string}|undefined{
  if(Object.keys(query).some(key=>!['direction','cursor'].includes(key)))throw invalid();
  if(query.direction===undefined&&query.cursor===undefined)return;
  if(!['older','newer'].includes(query.direction as string)||typeof query.cursor!=='string'||query.cursor.length>260)throw invalid();
  const parts=query.cursor.split('|');
  if(parts.length!==4||parts[0]!==scope||parts[1]!==query.direction)throw invalid();
  return {direction:query.direction as 'older'|'newer',position:timestamp(parts[2]),id:messagingId(parts[3])};
}
export function reactorsQuery(query:Record<string,unknown>,messageId:string):{emoji?:string;after?:number}{
  if(Object.keys(query).some(key=>!['emoji','cursor'].includes(key)))throw invalid();
  const emoji=query.emoji===undefined?undefined:messageEmoji(query.emoji);
  let after:number|undefined;
  if(query.cursor!==undefined){
    if(typeof query.cursor!=='string'||query.cursor.length>500)throw invalid();
    const parts=query.cursor.split('|');
    if(parts.length!==3||parts[0]!==messageId||parts[1]!==encodeURIComponent(emoji??'')||!/^\d+$/.test(parts[2]))throw invalid();
    after=Number(parts[2]);if(!Number.isSafeInteger(after)||after<1||after>2147483647)throw invalid();
  }
  return {emoji,after};
}

function timestamp(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value) || value.startsWith('0000'))
    throw invalid();
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 23) !== value.slice(0, 23))
    throw invalid();
  return value;
}

export function messagingCursor(
  query: Record<string, unknown>,
  scope: string,
): MessageCursor | undefined {
  if (Object.keys(query).some((key) => key !== 'cursor')) throw invalid();
  if (query.cursor === undefined) return undefined;
  if (typeof query.cursor !== 'string' || query.cursor.length > 180) throw invalid();
  const parts = query.cursor.split('|');
  if (parts[0] !== scope || parts.length !== (['list','hidden'].includes(scope) ? 4 : 3)) throw invalid();
  return {
    scope,
    position: timestamp(parts[1]),
    id: messagingId(parts.at(-1)),
    ...(['list','hidden'].includes(scope) ? { createdAt: timestamp(parts[2]) } : {}),
  };
}

export function receiptIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw invalid();
  const ids = value.map(messagingId);
  if (new Set(ids).size !== ids.length) throw invalid();
  return ids;
}

export function editMessage(body: unknown): { text: string; expectedVersion: number } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const fields = body as Record<string, unknown>;
  if (
    Object.keys(fields).length !== 2 ||
    Object.keys(fields).some((key) => !['text', 'expectedVersion'].includes(key)) ||
    !Number.isSafeInteger(fields.expectedVersion) ||
    (fields.expectedVersion as number) < 0
  )
    throw invalid();
  return { text: messageText(fields.text,true), expectedVersion: fields.expectedVersion as number };
}

export function deletionScope(body: unknown): 'self' | 'everyone' {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 1 || !['self', 'everyone'].includes(fields.scope as string))
    throw invalid();
  return fields.scope as 'self' | 'everyone';
}
