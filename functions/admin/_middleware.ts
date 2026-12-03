import type { Ctx } from '../../server/env.ts';
import { secure } from '../../server/http.ts';
import { adminIdentity } from '../../server/access.ts';

// The dashboard page itself is also behind Cloudflare Access; this check keeps it closed if Access is ever misconfigured.
const ADMIN_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

export const onRequest = async (ctx: Ctx) => {
  const who = await adminIdentity(ctx.request, ctx.env);
  if (!who) {
    return secure(new Response('Sign-in required. This page is protected by Cloudflare Access.', { status: 401, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
  }
  const res = secure(await ctx.next(), ADMIN_CSP);
  if (new URL(ctx.request.url).pathname.endsWith('.webmanifest')) res.headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
  return res;
};
