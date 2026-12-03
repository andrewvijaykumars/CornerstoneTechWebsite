import type { Ctx } from '../../../server/env.ts';
import { json, sameOrigin } from '../../../server/http.ts';
import { adminIdentity } from '../../../server/access.ts';

export const onRequest = async (ctx: Ctx) => {
  const who = await adminIdentity(ctx.request, ctx.env);
  if (!who) return json({ ok: false, message: 'Unauthorised' }, 401);
  if (ctx.request.method !== 'GET' && !sameOrigin(ctx.request)) return json({ ok: false, message: 'Request blocked' }, 403);
  ctx.data.admin = who;
  return ctx.next();
};
