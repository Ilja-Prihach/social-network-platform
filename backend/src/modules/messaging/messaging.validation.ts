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

export function messageText(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value).length > 10_000 ||
    value.includes('\0') ||
    /[\uD800-\uDFFF]/u.test(value)
  )
    throw invalid();
  return value;
}

export function newMessage(body: unknown): { clientMessageId: string; text: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const fields = body as Record<string, unknown>;
  if (
    Object.keys(fields).length !== 2 ||
    Object.keys(fields).some((key) => !['clientMessageId', 'text'].includes(key))
  )
    throw invalid();
  return { clientMessageId: messagingId(fields.clientMessageId), text: messageText(fields.text) };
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
  if (parts[0] !== scope || parts.length !== (scope === 'list' ? 4 : 3)) throw invalid();
  return {
    scope,
    position: timestamp(parts[1]),
    id: messagingId(parts.at(-1)),
    ...(scope === 'list' ? { createdAt: timestamp(parts[2]) } : {}),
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
  return { text: messageText(fields.text), expectedVersion: fields.expectedVersion as number };
}

export function deletionScope(body: unknown): 'self' | 'everyone' {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 1 || !['self', 'everyone'].includes(fields.scope as string))
    throw invalid();
  return fields.scope as 'self' | 'everyone';
}
