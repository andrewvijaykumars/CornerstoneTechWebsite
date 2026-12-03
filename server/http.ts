// _headers rules do not apply to Pages Functions responses, so every function response passes through here.
const BASE_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex',
};
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export function secure(res: Response, csp = API_CSP): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(BASE_HEADERS)) out.headers.set(k, v);
  out.headers.set('Content-Security-Policy', csp);
  if (!out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'no-store');
  return out;
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  secure(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } }));

export const redirect = (location: string, status = 303) => secure(new Response(null, { status, headers: { Location: location } }));

export const noContent = () => secure(new Response(null, { status: 204 }));

export const wantsJson = (req: Request) => (req.headers.get('Accept') ?? '').includes('application/json');

/** Reads a form post or JSON body into a flat string map, with a size cap. */
export async function readBody(req: Request, maxBytes = 16_384): Promise<Record<string, string>> {
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > maxBytes) throw new HttpError(413, 'Request too large.');
  const type = req.headers.get('Content-Type') ?? '';
  const out: Record<string, string> = {};
  if (type.includes('application/json')) {
    const text = await req.text();
    if (text.length > maxBytes) throw new HttpError(413, 'Request too large.');
    const data = JSON.parse(text) as Record<string, unknown>;
    for (const [k, v] of Object.entries(data)) if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
    return out;
  }
  const form = await req.formData();
  for (const [k, v] of form.entries()) if (typeof v === 'string') out[k] = v;
  return out;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Rejects cross-site posts (CSRF) while allowing same-origin fetches and plain form posts. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.get('Origin');
  if (origin && origin !== new URL(req.url).origin) return false;
  return true;
}

export const clientIp = (req: Request) => req.headers.get('CF-Connecting-IP') ?? '0.0.0.0';

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|headless|lighthouse|curl|wget|python-requests/i;
