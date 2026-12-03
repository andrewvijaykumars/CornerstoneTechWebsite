import type { Ctx } from '../../../server/env.ts';
import { secure } from '../../../server/http.ts';

// Step 2: exchange the code for a token and hand it to the CMS window using the Decap postMessage protocol.
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page(origin: string, status: 'success' | 'error', content: unknown): Response {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  // Escape "<" so no value can close the script element. Char code 92 is a backslash, so
  // JSON.stringify output never contains a literal "<".
  const js = (v: unknown) => JSON.stringify(v).split('<').join(String.fromCharCode(92) + 'u003c');
  // The token is delivered only through postMessage (to the same-origin opener); the visible page never prints it.
  const heading = status === 'error' ? 'Sign-in problem' : 'Signing in…';
  const visible =
    status === 'error'
      ? escapeHtml((content as { message?: string }).message ?? 'Sign-in failed. Please try again.')
      : 'Signing you in… You can close this window if it does not close by itself.';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${heading}</title></head><body><p>${visible}</p>
<p><a href="/cms/">Return to the editor</a></p>
<script nonce="${nonce}">
(function () {
  var origin = ${js(origin)};
  var message = ${js(message)};
  function receive(e) {
    if (e.origin !== origin) return;
    window.removeEventListener('message', receive);
    if (window.opener) { try { window.opener.postMessage(message, origin); } catch (err) {} }
    setTimeout(function () { window.close(); }, 200);
  }
  window.addEventListener('message', receive);
  if (window.opener) { try { window.opener.postMessage('authorizing:github', origin); } catch (err) {} }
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
  const cookieHeader = request.headers.get('Cookie') ?? '';
  const cookie = cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('cms_state='))
    ?.slice('cms_state='.length);
  if (!code || !state || !cookie || state !== cookie) {
    console.warn('CMS sign-in: rejected before token exchange', { hasCode: Boolean(code), hasState: Boolean(state), hasCookie: Boolean(cookie) });
    return page(origin, 'error', { message: 'Sign-in expired. Please try again.' });
  }
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    console.error('CMS sign-in: GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is not set for this deployment.');
    return page(origin, 'error', { message: 'GitHub sign-in is not configured.' });
  }

  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'cornerstone-cms' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${origin}/api/cms/callback` }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string };
  if (!data.access_token) {
    console.warn('CMS sign-in: GitHub token exchange failed', data.error ?? data.error_description);
    return page(origin, 'error', { message: data.error_description ?? (data.error ? `GitHub sign-in failed (${data.error}).` : 'GitHub sign-in failed.') });
  }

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
      console.warn(`CMS sign-in refused for GitHub user ${login ?? 'unknown'}; allowed: ${allowed.join(', ')}`);
      return page(origin, 'error', { message: `This GitHub account (${login ?? 'unknown'}) is not allowed to use the Cornerstone Tech editor. Allowed: ${allowed.join(', ')}.` });
    }
  }
  console.log('CMS sign-in succeeded');
  return page(origin, 'success', { token: data.access_token, provider: 'github' });
};
