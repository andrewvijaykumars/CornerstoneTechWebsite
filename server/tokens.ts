// Compact HMAC-SHA256 signed tokens: base64url(JSON payload) + "." + base64url(signature).
// Stateless, so no token table is needed; expiry is carried in the payload.

export type TokenPayload = {
  /** kind: c = confirm, d = download, u = unsubscribe */
  k: 'c' | 'd' | 'u';
  /** lead id */
  l: number;
  /** whitepaper slug */
  w?: string;
  /** newsletter opt-in */
  n?: 0 | 1;
  /** visitor id to link on confirmation */
  v?: string;
  /** expiry, epoch ms (absent = never expires) */
  e?: number;
};

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error('TOKEN_SECRET must be at least 32 characters.');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signToken(payload: TokenPayload, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function verifyToken(token: string | null | undefined, secret: string, kind: TokenPayload['k'], now = Date.now()): Promise<TokenPayload | null> {
  if (!token || token.length > 1024) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await key(secret), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body))) as TokenPayload;
    if (p.k !== kind || !Number.isInteger(p.l)) return null;
    if (p.e !== undefined && p.e < now) return null;
    return p;
  } catch {
    return null;
  }
}

export const DAY = 86_400_000;
