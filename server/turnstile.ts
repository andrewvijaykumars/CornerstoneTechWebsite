import type { Env } from './env.ts';

type SiteVerify = { success: boolean; action?: string; hostname?: string; 'error-codes'?: string[] };

// Cloudflare's documented always-pass test secret. It accepts any token, so we skip the network call (works offline).
const ALWAYS_PASS = '1x0000000000000000000000000000000AA';

export async function verifyTurnstile(env: Env, token: string | undefined, ip: string, action?: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) throw new Error('TURNSTILE_SECRET is not configured.');
  if (!token || token.length > 2048) return false;
  if (env.TURNSTILE_SECRET === ALWAYS_PASS) {
    if (env.SITE_URL?.startsWith('https://')) console.warn('Turnstile is using the always-pass TEST secret. Set a real TURNSTILE_SECRET.');
    return true;
  }
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  if (!res.ok) return false;
  const out = (await res.json()) as SiteVerify;
  if (!out.success) return false;
  // Test keys report action "test"; real keys echo the widget's data-action.
  if (action && out.action && out.action !== 'test' && out.action !== action) return false;
  return true;
}
