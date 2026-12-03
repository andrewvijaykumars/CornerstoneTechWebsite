import type { Ctx } from '../../../server/env.ts';
import { secure } from '../../../server/http.ts';

// Step 2: exchange the code for a token and hand it to the CMS window using the Decap postMessage protocol.
function page(origin: string, status: 'success' | 'error', content: unknown): Response {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  // Escape "<" so no value can close the script element.
  const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Signing in…</title></head><body><p>Signing you in…</p>
<script nonce="${nonce}">
(function () {
  var origin = ${js(origin)};
  var message = ${js(message)};
  function receive(e) {
    if (e.origin !== origin) return;
    window.removeEventListener('message', receive);
    window.opener.postMessage(message, origin);
    setTimeout(function () { window.close(); }, 200);
  }
  window.addEventListener('message', receive);
  if (window.opener) window.opener.postMessage('authorizing:github', origin);
})();
</script></body></html>`;
  const res = secure(new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }), `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`);
  res.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  res.headers.append('Set-Cookie', 'cms_state=; Path=/api/cms/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return res;
}

export const onRequestGet = async ({ request, env }: Ctx) => {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = /(?:^|;\s*)cms_state=([\w-]+)/.exec(request.headers.get('Cookie') ?? '')?.[1];
  if (!code || !state || !cookie || state !== cookie) return page(origin, 'error', { message: 'Sign-in expired. Please try again.' });
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return page(origin, 'error', { message: 'GitHub sign-in is not configured.' });

  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'cornerstone-cms' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${origin}/api/cms/callback` }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!data.access_token) return page(origin, 'error', { message: data.error_description ?? 'GitHub sign-in failed.' });

  // Only allow-listed GitHub accounts may use the editor, even if another account could otherwise sign in.
  const allowed = (env.CMS_ALLOWED_USERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length) {
    const who = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${data.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'cornerstone-cms' },
    });
    const login = who.ok ? ((await who.json()) as { login?: string }).login?.toLowerCase() : undefined;
    if (!login || !allowed.includes(login)) {
      // Revoke the token we will not use.
      await fetch(`https://api.github.com/applications/${env.GITHUB_CLIENT_ID}/token`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`, Accept: 'application/vnd.github+json', 'User-Agent': 'cornerstone-cms', 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: data.access_token }),
      }).catch(() => {});
      console.warn(`CMS sign-in refused for GitHub user ${login ?? 'unknown'}`);
      return page(origin, 'error', { message: 'This GitHub account is not allowed to use the Cornerstone Tech editor.' });
    }
  }
  return page(origin, 'success', { token: data.access_token, provider: 'github' });
};
