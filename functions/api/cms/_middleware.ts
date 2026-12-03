import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { adminIdentity } from '../../../server/access.ts';

// Editor sign-in endpoints sit behind the same Cloudflare Access application as /cms/ once it is configured.
export const onRequest = async (ctx: Ctx) => {
  if (ctx.env.ACCESS_TEAM_DOMAIN && ctx.env.ACCESS_AUD && !(await adminIdentity(ctx.request, ctx.env))) {
    return json({ ok: false, message: 'Unauthorised' }, 401);
  }
  return ctx.next();
};
