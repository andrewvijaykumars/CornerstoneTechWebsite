import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { outbox } from '../../../server/email.ts';

// Local testing only: exposes emails captured in 'log' mode. Returns 404 everywhere else.
export const onRequestGet = async ({ request, env }: Ctx) => {
  const host = new URL(request.url).hostname;
  if (env.EMAIL_PROVIDER !== 'log' || (host !== 'localhost' && host !== '127.0.0.1')) return json({ ok: false }, 404);
  return json({ emails: outbox });
};
