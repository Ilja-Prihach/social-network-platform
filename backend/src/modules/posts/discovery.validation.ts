import { PublicHttpError } from '../../shared/public-http-error';

export const invalidDiscovery = () => new PublicHttpError(400, 'VALIDATION_ERROR', 'Check the discovery filters');
export const invalidDiscoveryCursor = () => new PublicHttpError(400, 'INVALID_CURSOR', 'Reload the list');

export function discoveryLimit(query: Record<string, unknown>, keys: string[], fallback = 12): number {
  if (Object.keys(query).some((key) => !keys.includes(key))) throw invalidDiscovery();
  if (query.limit === undefined) return fallback;
  if (typeof query.limit !== 'string' || !/^[1-9]\d?$/.test(query.limit) || Number(query.limit) > 50)
    throw invalidDiscovery();
  return Number(query.limit);
}

export function positionCursor(scope: string, position: { id: number; time: string }): string {
  return Buffer.from(JSON.stringify({ version: 1, scope, ...position })).toString('base64url');
}

export function readPositionCursor(value: unknown, scope: string): { id: number; time: string } | null {
  if (value === undefined) return null;
  try {
    if (typeof value !== 'string' || value.length > 2048 || !/^[\w-]+$/.test(value)) throw invalidDiscoveryCursor();
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.toString('base64url') !== value) throw invalidDiscoveryCursor();
    const p = JSON.parse(bytes.toString('utf8'));
    if (!p || Object.keys(p).length !== 4 || p.version !== 1 || p.scope !== scope ||
      !Number.isInteger(p.id) || p.id < 1 || p.id > 2147483647 || typeof p.time !== 'string' ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(p.time) ||
      new Date(p.time).toISOString() !== p.time.slice(0, 23) + 'Z') throw invalidDiscoveryCursor();
    return { id: p.id, time: p.time };
  } catch { throw invalidDiscoveryCursor(); }
}
