import { bffFetch } from '@/shared/api/server/bffFetch';
import { forwardSetCookie } from '@/shared/api/server/cookies';
import { buildJsonResponse } from '@/shared/api/server/bffResponse';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const payload = { email: body?.email, password: body?.password, userName: body?.userName };

  const { res, setCookie } = await bffFetch('/api/v1/auth/registration', {
    method: 'POST',
    json: payload,
    withAuth: false,
  });

  const nextResponse = await buildJsonResponse(res);

  if (setCookie) forwardSetCookie(nextResponse, setCookie);
  return nextResponse;
}
