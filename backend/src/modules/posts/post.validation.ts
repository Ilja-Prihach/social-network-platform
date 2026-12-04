import { PublicHttpError } from '../../shared/public-http-error';
import { uploadIdPattern } from './post-image-storage';

export interface NewPost {
  description: string;
  location: string;
  uploadIds: string[];
}

export interface PostPage {
  pageSize: number;
  cursor: number;
  direction: 'asc' | 'desc';
}

function invalid(): PublicHttpError {
  return new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the post fields');
}

function validText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !value.includes('\0') &&
    Buffer.from(value, 'utf8').toString('utf8') === value
  );
}

function postDescription(value: unknown): string {
  if (!validText(value) || !value.trim() || value.trim().length > 500)
    throw new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the description', {
      description: 'Use between 1 and 500 characters',
    });
  return value.trim();
}

export function validatePostUpdate(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'description')) throw invalid();
  return postDescription(input.description);
}

export function validatePost(body: unknown): NewPost {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).some((key) => !['description', 'location', 'childrenMetadata'].includes(key))
  )
    throw invalid();
  const description = postDescription(input.description);
  if (input.location !== undefined && !validText(input.location)) throw invalid();
  const children = input.childrenMetadata;
  if (!Array.isArray(children) || !children.length || children.length > 10) throw invalid();
  const uploadIds = children.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalid();
    const child = item as Record<string, unknown>;
    if (
      Object.keys(child).some((key) => key !== 'uploadId') ||
      typeof child.uploadId !== 'string' ||
      !uploadIdPattern.test(child.uploadId.toLowerCase())
    )
      throw invalid();
    return child.uploadId.toLowerCase();
  });
  if (new Set(uploadIds).size !== uploadIds.length) throw invalid();
  return {
    description,
    location: (input.location as string | undefined)?.trim() ?? '',
    uploadIds,
  };
}

export function postInteger(value: unknown, allowZero = false): number {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value)) throw invalid();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number > 2147483647 || (!allowZero && number === 0))
    throw invalid();
  return number;
}

export function postPage(
  query: Record<string, unknown>,
  defaultSize: number,
  pathCursor?: string,
): PostPage {
  const pageSize = query.pageSize === undefined ? defaultSize : postInteger(query.pageSize);
  const cursor = postInteger(pathCursor ?? query.endCursorPostId ?? '0', true);
  if (
    pageSize > 50 ||
    (query.sortBy !== undefined && query.sortBy !== 'createdAt') ||
    (query.sortDirection !== undefined &&
      query.sortDirection !== 'asc' &&
      query.sortDirection !== 'desc') ||
    (pathCursor !== undefined &&
      query.endCursorPostId !== undefined &&
      postInteger(query.endCursorPostId, true) !== cursor)
  )
    throw invalid();
  return { pageSize, cursor, direction: query.sortDirection === 'asc' ? 'asc' : 'desc' };
}
