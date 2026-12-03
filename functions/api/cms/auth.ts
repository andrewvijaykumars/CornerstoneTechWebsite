import type { Ctx } from '../../../server/env.ts';
import { json, redirect } from '../../../server/http.ts';

// Step 1 of the Decap/Sveltia GitHub OAuth flow: send the editor to GitHub with a CSRF state cookie.
export const onRequestGet = async ({ request, env }: Ctx) => {
  if (!env.GITHUB_CLIENT_ID) return json({ ok: false, message: 'GITHUB_CLIENT_ID is not configured.' }, 503);
  const state = crypto.randomUUID();
  const callback = new URL('/api/cms/callback', request.url).href;
  const gh = new URL('https://github.com/login/oauth/authorize');
  gh.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  gh.searchParams.set('redirect_uri', callback);
  gh.searchParams.set('scope', env.GITHUB_OAUTH_SCOPE || 'public_repo,user:email');
  gh.searchParams.set('state', state);
  const res = redirect(gh.href, 302);
  res.headers.append('Set-Cookie', `cms_state=${state}; Path=/api/cms/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return res;
};
