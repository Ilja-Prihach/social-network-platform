import { PublicHttpError } from '../../shared/public-http-error';
import { postInteger } from './post.validation';

export interface NewComment {
  text: string;
  requestId: string;
}
export interface CommentPageInput {
  pageSize: number;
  cursor?: number;
}
const invalid = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the comment fields');

export function newComment(body: unknown): NewComment {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !['text', 'requestId'].includes(key)) ||
    typeof input.text !== 'string' ||
    input.text.includes('\0') ||
    Buffer.from(input.text, 'utf8').toString('utf8') !== input.text ||
    !input.text.trim() ||
    Array.from(input.text.trim()).length > 2000 ||
    typeof input.requestId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)
  )
    throw invalid();
  return { text: input.text.trim(), requestId: input.requestId.toLowerCase() };
}

export function commentPage(query: Record<string, unknown>): CommentPageInput {
  if (Object.keys(query).some((key) => !['pageSize', 'cursor'].includes(key))) throw invalid();
  const pageSize = query.pageSize === undefined ? 20 : postInteger(query.pageSize);
  if (pageSize > 50) throw invalid();
  return { pageSize, cursor: query.cursor === undefined ? undefined : postInteger(query.cursor) };
}
