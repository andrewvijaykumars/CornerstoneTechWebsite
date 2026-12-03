import type { Ctx } from '../../server/env.ts';
import { redirect, secure } from '../../server/http.ts';
import { verifyToken } from '../../server/tokens.ts';
import { findWhitepaper } from '../../server/whitepapers.ts';
import { getLead, rescore } from '../../server/leads.ts';

export const onRequestGet = async ({ request, env, waitUntil }: Ctx) => {
  const tok = await verifyToken(new URL(request.url).searchParams.get('t'), env.TOKEN_SECRET, 'd');
  if (!tok?.w) return redirect('/subscribe/error/');
  const [lead, paper] = await Promise.all([getLead(env, tok.l), findWhitepaper(env, request, tok.w)]);
  if (!lead || !paper) return redirect('/subscribe/error/');

  const obj = env.WHITEPAPERS ? await env.WHITEPAPERS.get(paper.file) : null;
  if (!obj) {
    console.error(`Whitepaper object missing in R2: ${paper.file}`);
    return redirect('/subscribe/error/');
  }

  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO events (visitor_id, lead_id, type, path, meta, ts) VALUES (NULL, ?1, 'download', ?2, ?3, ?4)").bind(lead.id, `/whitepapers/${paper.slug}/`, paper.slug, now),
    env.DB.prepare('UPDATE downloads SET count = count + 1, last_download = ?3 WHERE lead_id = ?1 AND whitepaper = ?2').bind(lead.id, paper.slug, now),
  ]);
  waitUntil(rescore(env, request, lead.id, now).catch((e) => console.error('rescore', e)));

  return secure(
    new Response(obj.body, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${paper.slug}.pdf"`,
        'Content-Length': String(obj.size),
        'Cache-Control': 'private, no-store',
      },
    }),
  );
};
