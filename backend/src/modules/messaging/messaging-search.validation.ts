import { createHash } from 'node:crypto';
import { PublicHttpError } from '../../shared/public-http-error';
import { messageFields, messageText, messagingCursor, messagingId } from './messaging.validation';

export function searchQuery(actorId: string, query: Record<string, unknown>) {
  const fields = messageFields(query, ['q'], ['conversationId', 'cursor']);
  const q = messageText(fields.q).trim();
  const length = Array.from(q).length;
  if (length < 2 || length > 200)
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the messaging parameters');
  const conversationId = fields.conversationId === undefined ? undefined : messagingId(fields.conversationId);
  const scope = createHash('sha256').update(JSON.stringify([actorId, q, conversationId ?? null])).digest('hex');
  const after = messagingCursor(fields.cursor === undefined ? {} : { cursor: fields.cursor }, scope);
  // A dedicated escape character also keeps literal backslashes literal.
  const pattern = '%' + q.replace(/[!%_]/g, '!$&') + '%';
  return { q, conversationId, scope, after, pattern };
}
