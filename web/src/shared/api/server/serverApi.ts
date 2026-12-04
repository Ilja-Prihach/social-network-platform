import 'server-only';

import { headers as requestHeaders } from 'next/headers';

import { bffFetch } from './bffFetch';

type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE';

type ServerRequestOptions = {
  method?: HttpMethod;
  body?: unknown;
  headers?: HeadersInit;
  withAuth?: boolean;
  session?: boolean | 'optional';
};

export async function serverApi<T>(path: string, options: ServerRequestOptions = {}): Promise<T> {
  let res: Response;
  if (options.session) {
    const method = options.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD')
      throw new Error('Session SSR requests must be read-only');
    const cookie = (await requestHeaders())
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .filter((part) => /^(?:__Host-session|session)=/.test(part))
      .join('; ');
    if (!cookie && options.session !== 'optional') throw { status: 401, data: null };
    const apiUrl = process.env.API_URL?.replace(/\/$/, '');
    if (!apiUrl) throw new Error('API_URL is not configured');
    if (!path.startsWith('/api/v1/')) throw new Error('Invalid session API path');
    res = await fetch(`${apiUrl}${path}`, {
      method,
      headers: cookie ? { Cookie: cookie } : {},
      cache: 'no-store',
    });
  } else {
    ({ res } = await bffFetch(path, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      json: options.body,
      withAuth: options.withAuth,
    }));
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    throw {
      status: res.status,
      data,
    };
  }

  return data as T;
}
