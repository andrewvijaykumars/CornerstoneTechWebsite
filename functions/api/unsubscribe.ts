import type { Ctx } from '../../server/env.ts';
import { json, readBody, redirect, secure } from '../../server/http.ts';
import { verifyToken } from '../../server/tokens.ts';

// GET (a link in an email) never changes anything, so link scanners cannot unsubscribe people by accident.
export const onRequestGet = async ({ request }: Ctx) => {
  const t = new URL(request.url).searchParams.get('t') ?? '';
  return redirect(`/unsubscribe/?t=${encodeURIComponent(t)}`);
};

// POST from the /unsubscribe/ page or an RFC 8058 one-click request from the mail client.
export const onRequestPost = async ({ request, env }: Ctx) => {
  const url = new URL(request.url);
  let body: Record<string, string> = {};
  try {
    body = await readBody(request, 4096);
  } catch {
    /* one-click requests may have an empty body */
  }
  const tok = await verifyToken(body.t || url.searchParams.get('t'), env.TOKEN_SECRET, 'u');
  const oneClick = body['List-Unsubscribe'] === 'One-Click';
  if (!tok) return oneClick ? json({ ok: false }, 400) : redirect('/subscribe/error/');

  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("UPDATE leads SET newsletter = 0, status = 'unsubscribed', updated_at = ?2 WHERE id = ?1").bind(tok.l, now),
    env.DB.prepare("INSERT INTO consents (lead_id, purpose, granted, wording_version, page, ts) SELECT ?1, 'newsletter', 0, 'unsubscribe', ?2, ?3 WHERE EXISTS (SELECT 1 FROM leads WHERE id = ?1)").bind(
      tok.l,
      oneClick ? 'one-click' : '/unsubscribe/',
      now,
    ),
  ]);
  return oneClick ? secure(new Response('Unsubscribed', { status: 200 })) : redirect('/unsubscribe/?done=1');
};
