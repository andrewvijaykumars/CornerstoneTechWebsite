import type { Ctx } from '../../server/env.ts';
import { secure } from '../../server/http.ts';

// Sveltia CMS is a single-page app that needs GitHub's API, inline styles and blob: workers, so /cms/ gets its own policy.
const CMS_CSP = [
  "default-src 'self'",
  "script-src 'self' https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https://*.githubusercontent.com https://avatars.githubusercontent.com",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data: https://api.github.com https://*.githubusercontent.com https://unpkg.com https://www.githubstatus.com",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

export const onRequest = async (ctx: Ctx) => {
  const res = secure(await ctx.next(), CMS_CSP);
  res.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none'); // the GitHub sign-in popup must be able to message this window
  res.headers.set('Cache-Control', 'no-cache');
  if (new URL(ctx.request.url).pathname.endsWith('.webmanifest')) res.headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
  return res;
};
