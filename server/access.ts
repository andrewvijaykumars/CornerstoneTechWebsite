import type { Env } from './env.ts';

// Verifies the Cloudflare Access JWT (Cf-Access-Jwt-Assertion) so admin endpoints stay closed even if the
// Access application is misconfigured. https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/

type Jwk = JsonWebKey & { kid: string };
let certCache: { at: number; keys: Jwk[] } | null = null;

const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function certs(team: string): Promise<Jwk[]> {
  if (certCache && Date.now() - certCache.at < 3_600_000) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('Could not load Access certificates.');
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certCache = { at: Date.now(), keys };
  return keys;
}

export async function adminIdentity(req: Request, env: Env): Promise<string | null> {
  const host = new URL(req.url).hostname;
  if (env.ADMIN_DEV_BYPASS === '1' && (host === 'localhost' || host === '127.0.0.1')) return 'dev@localhost';
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;

  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(dec(h))) as { alg: string; kid: string };
    if (header.alg !== 'RS256') return null;
    const jwk = (await certs(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, dec(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(dec(p))) as { aud: string | string[]; exp: number; iss: string; email?: string };
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(env.ACCESS_AUD)) return null;
    if (claims.exp * 1000 < Date.now()) return null;
    if (claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
    return claims.email ?? 'service-token';
  } catch {
    return null;
  }
}
