import type { Ctx } from '../../server/env.ts';
import { redirect } from '../../server/http.ts';
import { DAY, signToken, verifyToken } from '../../server/tokens.ts';
import { findWhitepaper } from '../../server/whitepapers.ts';
import { sendMail, welcomeEmail, whitepaperEmail } from '../../server/email.ts';
import { getLead, linkVisitor, notify, rescore, siteUrl } from '../../server/leads.ts';
import { isVisitorId } from '../../server/validate.ts';

export const onRequestGet = async ({ request, env }: Ctx) => {
  const url = new URL(request.url);
  const tok = await verifyToken(url.searchParams.get('t'), env.TOKEN_SECRET, 'c');
  if (!tok) return redirect('/subscribe/error/');
  const lead = await getLead(env, tok.l);
  if (!lead) return redirect('/subscribe/error/');

  const now = Date.now();
  const firstConfirm = !lead.confirmed_at;
  await env.DB.prepare(
    `UPDATE leads SET status = 'confirmed', confirmed_at = COALESCE(confirmed_at, ?2), newsletter = MAX(newsletter, ?3), updated_at = ?2 WHERE id = ?1`,
  )
    .bind(lead.id, now, tok.n ?? 0)
    .run();
  if (tok.v && isVisitorId(tok.v)) await linkVisitor(env, lead.id, tok.v);

  const site = siteUrl(env, request);
  const unsubscribe = `${site}/unsubscribe/?t=${await signToken({ k: 'u', l: lead.id }, env.TOKEN_SECRET)}`;
  let target = '/subscribe/confirmed/';
  const paper = tok.w ? await findWhitepaper(env, request, tok.w) : null;

  try {
    if (paper) {
      const d = await signToken({ k: 'd', l: lead.id, w: paper.slug, e: now + 7 * DAY }, env.TOKEN_SECRET);
      target = `/subscribe/confirmed/?d=${d}`;
      const row = await env.DB.prepare('SELECT sent_at FROM downloads WHERE lead_id = ?1 AND whitepaper = ?2').bind(lead.id, paper.slug).first<{ sent_at: number | null }>();
      if (!row?.sent_at) {
        await sendMail(env, { to: lead.email, ...whitepaperEmail({ site, name: lead.name, title: paper.title, link: `${site}/api/download?t=${d}`, unsubscribe }) });
        await env.DB.prepare('UPDATE downloads SET sent_at = ?3 WHERE lead_id = ?1 AND whitepaper = ?2').bind(lead.id, paper.slug, now).run();
      }
    } else if (tok.n && firstConfirm) {
      await sendMail(env, { to: lead.email, ...welcomeEmail({ site, name: lead.name, unsubscribe }) });
    }
  } catch (e) {
    console.error('confirm email failed', e);
  }

  await env.DB.prepare("INSERT INTO events (visitor_id, lead_id, type, path, meta, ts) VALUES (?1, ?2, 'confirm', '/api/confirm', ?3, ?4)")
    .bind(tok.v ?? null, lead.id, paper ? `whitepaper:${paper.slug}` : 'newsletter', now)
    .run();
  const score = await rescore(env, request, lead.id, now);
  if (firstConfirm) {
    const fresh = (await getLead(env, lead.id)) ?? lead;
    await notify(env, request, `New lead: ${fresh.name ?? fresh.email}`, fresh, score, [['Asked for', paper ? `Whitepaper: ${paper.title}` : 'Newsletter']]);
  }
  return redirect(target);
};
