import type { Ctx } from '../../server/env.ts';
import { BOT_UA, clientIp, noContent, json, sameOrigin } from '../../server/http.ts';
import { isPath, isVisitorId } from '../../server/validate.ts';
import { allow } from '../../server/ratelimit.ts';
import { rescore } from '../../server/leads.ts';

const TYPES = new Set(['view', 'read', 'cta', 'share', 'form']);
const SCORING = new Set(['read', 'cta', 'view']);

type Beacon = { v?: unknown; t?: unknown; p?: unknown; m?: unknown; r?: unknown; n?: unknown; d?: unknown; u?: { s?: unknown; m?: unknown; c?: unknown } };

const str = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max).replace(/[^\w\-.:/@ +,&'()]/g, '') : null);

export const onRequestPost = async (ctx: Ctx) => {
  try {
    return await handle(ctx);
  } catch (e) {
    // Analytics must never surface errors to visitors.
    console.error('track failed', e);
    return noContent();
  }
};

const handle = async ({ request, env, waitUntil }: Ctx) => {
  if (!sameOrigin(request) || BOT_UA.test(request.headers.get('User-Agent') ?? '')) return noContent();
  const text = await request.text();
  if (text.length > 4096) return json({ ok: false }, 413);
  let b: Beacon;
  try {
    b = JSON.parse(text) as Beacon;
  } catch {
    return json({ ok: false }, 400);
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ ok: false }, 400);
  if (!isVisitorId(b.v) || typeof b.t !== 'string' || !TYPES.has(b.t) || !isPath(b.p)) return json({ ok: false }, 400);
  if (b.p.startsWith('/admin') || b.p.startsWith('/cms')) return noContent();
  if (!(await allow(env, 'track', clientIp(request), 120, 60_000))) return json({ ok: false }, 429);

  const now = Date.now();
  const newSession = b.t === 'view' && b.n === 1 ? 1 : 0;
  const u = b.u ?? {};
  const ref = str(b.r, 100);
  const source = str(u.s, 80) ?? ref;
  const medium = str(u.m, 80) ?? (ref ? 'referral' : null);
  const campaign = str(u.c, 80);
  const meta = b.t === 'read' ? `${str(b.m, 100) ?? ''}${typeof b.d === 'number' ? ` ${Math.min(100, Math.round(b.d))}%` : ''}` : str(b.m, 120);

  const visitor = await env.DB.prepare(
    `INSERT INTO visitors (id, first_seen, last_seen, sessions, source, medium, campaign, referrer, landing)
     VALUES (?1, ?2, ?2, 1, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT (id) DO UPDATE SET last_seen = ?2, sessions = sessions + ?8
     RETURNING lead_id`,
  )
    .bind(b.v, now, source, medium, campaign, ref, b.p, newSession)
    .first<{ lead_id: number | null }>();
  const leadId = visitor?.lead_id ?? null;

  await env.DB.prepare('INSERT INTO events (visitor_id, lead_id, type, path, meta, ts) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(b.v, leadId, b.t, b.p, meta, now)
    .run();

  if (leadId && SCORING.has(b.t)) waitUntil(rescore(env, request, leadId, now).catch((e) => console.error('rescore', e)));
  return noContent();
};
