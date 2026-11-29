import { bffFetch } from '@/shared/api/server/bffFetch';
import { forwardSetCookie } from '@/shared/api/server/cookies';
import { buildJsonResponse } from '@/shared/api/server/bffResponse';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  const { res, setCookie } = await bffFetch('/api/v1/auth/registration-confirmation', {
    method: 'POST',
    json: { confirmationCode: body?.confirmationCode },
    withAuth: false,
  });

  const nextResponse = await buildJsonResponse(res);

  if (setCookie) forwardSetCookie(nextResponse, setCookie);
  return nextResponse;
}
