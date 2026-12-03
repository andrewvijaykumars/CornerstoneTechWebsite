import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { adminIdentity } from '../../../server/access.ts';

// The OAuth endpoints must be reachable by GitHub's cross-site redirect back from github.com, which
// never carries a Cloudflare Access session, so they protect themselves with the CSRF state cookie
// and the CMS_ALLOWED_USERS allow-list instead. Every other /api/cms endpoint stays behind the same
// Cloudflare Access application as /cms/.
const SIGN_IN_PATHS = new Set(['/api/cms/auth', '/api/cms/callback']);

export const onRequest = async (ctx: Ctx) => {
  const rawPath = new URL(ctx.request.url).pathname;
  const path = rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  if (!SIGN_IN_PATHS.has(path) && ctx.env.ACCESS_TEAM_DOMAIN && ctx.env.ACCESS_AUD && !(await adminIdentity(ctx.request, ctx.env))) {
    return json({ ok: false, message: 'Unauthorised' }, 401);
  }
  return ctx.next();
};
