import type { Ctx } from '../../server/env.ts';
import { HttpError, clientIp, json, readBody, redirect, sameOrigin, wantsJson } from '../../server/http.ts';
import { cleanEmail, cleanText, isPath, isSlug, isVisitorId } from '../../server/validate.ts';
import { verifyTurnstile } from '../../server/turnstile.ts';
import { allow } from '../../server/ratelimit.ts';
import { findWhitepaper } from '../../server/whitepapers.ts';
import { DAY, signToken } from '../../server/tokens.ts';
import { confirmEmail, sendMail, welcomeEmail, whitepaperEmail } from '../../server/email.ts';
import { siteUrl, type LeadRow } from '../../server/leads.ts';

const DONE_MESSAGE = 'Please check your inbox. We have sent you an email to confirm your address.';

export const onRequestPost = async ({ request, env }: Ctx) => {
  const asJson = wantsJson(request);
  const fail = (status: number, message: string) => (asJson ? json({ ok: false, message }, status) : redirect('/subscribe/error/'));
  const done = (extra: Record<string, unknown> = {}) => (asJson ? json({ ok: true, message: DONE_MESSAGE, ...extra }) : redirect('/subscribe/check-email/'));

  if (!sameOrigin(request)) return fail(403, 'Request blocked.');
  if ((env.EMAIL_PROVIDER !== 'log' && !env.RESEND_API_KEY) || !env.TURNSTILE_SECRET) {
    return fail(503, 'Sign-ups are temporarily unavailable. Please email us instead.');
  }

  let f: Record<string, string>;
  try {
    f = await readBody(request);
  } catch (e) {
    return fail(e instanceof HttpError ? e.status : 400, 'We could not read that form. Please try again.');
  }

  // Honeypot: bots fill every field. Pretend success and do nothing.
  if (f.website) return done();

  const ip = clientIp(request);
  if (!(await allow(env, 'subscribe-ip', ip, 8, 600_000))) return fail(429, 'Too many attempts. Please try again in a few minutes.');

  const kind = f.kind === 'whitepaper' ? 'whitepaper' : f.kind === 'newsletter' ? 'newsletter' : null;
  const email = cleanEmail(f.email);
  const name = cleanText(f.name, 100);
  const company = cleanText(f.company, 120);
  const page = isPath(f.page) ? f.page : null;
  const visitor = isVisitorId(f.v) ? f.v : undefined;
  const wantsNewsletter = f.consent_newsletter === '1' || f.consent_newsletter === 'on';
  const version = cleanText(f.consent_version, 20) ?? 'unknown';

  if (!kind) return fail(400, 'Unknown request.');
  if (!email) return fail(400, 'Please enter a valid email address.');
  if (kind === 'whitepaper' && !name) return fail(400, 'Please tell us your name.');
  if (kind === 'whitepaper' && !(f.consent_whitepaper === '1' || f.consent_whitepaper === 'on')) return fail(400, 'Please tick the box so we can email you the whitepaper.');
  if (kind === 'newsletter' && !wantsNewsletter) return fail(400, 'Please tick the box so we can email you.');

  let paper = null;
  if (kind === 'whitepaper') {
    if (!isSlug(f.whitepaper)) return fail(400, 'Unknown whitepaper.');
    paper = await findWhitepaper(env, request, f.whitepaper);
    if (!paper) return fail(404, 'That whitepaper is not available.');
  }

  try {
    if (!(await verifyTurnstile(env, f['cf-turnstile-response'], ip, kind))) return fail(400, 'The security check failed. Please try again.');
  } catch (e) {
    console.error(e);
    return fail(503, 'Sign-ups are temporarily unavailable. Please email us instead.');
  }

  if (!(await allow(env, 'subscribe-email', email, 3, 3_600_000))) return done();

  const now = Date.now();
  const lead = await env.DB.prepare(
    `INSERT INTO leads (email, name, company, status, created_at, updated_at) VALUES (?1, ?2, ?3, 'pending', ?4, ?4)
     ON CONFLICT (email) DO UPDATE SET
       name = CASE WHEN status = 'confirmed' THEN COALESCE(name, ?2) ELSE COALESCE(?2, name) END,
       company = CASE WHEN status = 'confirmed' THEN COALESCE(company, ?3) ELSE COALESCE(?3, company) END,
       updated_at = ?4
     RETURNING *`,
  )
    .bind(email, name, company, now)
    .first<LeadRow>();
  if (!lead) return fail(500, 'Something went wrong. Please try again.');

  const consents = [
    ...(kind === 'whitepaper' ? ['whitepaper'] : []),
    ...(wantsNewsletter ? ['newsletter'] : []),
  ].map((purpose) =>
    env.DB.prepare('INSERT INTO consents (lead_id, purpose, granted, wording_version, page, ts) VALUES (?1, ?2, 1, ?3, ?4, ?5)').bind(lead.id, purpose, version, page, now),
  );
  if (paper) {
    consents.push(
      env.DB.prepare('INSERT INTO downloads (lead_id, whitepaper, requested_at) VALUES (?1, ?2, ?3) ON CONFLICT (lead_id, whitepaper) DO UPDATE SET requested_at = ?3').bind(lead.id, paper.slug, now),
    );
  }
  if (consents.length) await env.DB.batch(consents);

  const site = siteUrl(env, request);
  const secret = env.TOKEN_SECRET;
  const dev = env.EMAIL_PROVIDER === 'log' ? ({} as Record<string, string>) : null;

  try {
    if (lead.status === 'confirmed') {
      // Address already proven: deliver directly. The response is identical so it does not reveal who is subscribed.
      const unsubscribe = `${site}/unsubscribe/?t=${await signToken({ k: 'u', l: lead.id }, secret)}`;
      if (wantsNewsletter && !lead.newsletter) {
        await env.DB.prepare('UPDATE leads SET newsletter = 1 WHERE id = ?1').bind(lead.id).run();
        if (!paper) await sendMail(env, { to: email, ...welcomeEmail({ site, name: lead.name, unsubscribe }) });
      }
      if (paper) {
        const t = await signToken({ k: 'd', l: lead.id, w: paper.slug, e: now + 7 * DAY }, secret);
        await sendMail(env, { to: email, ...whitepaperEmail({ site, name: lead.name, title: paper.title, link: `${site}/api/download?t=${t}`, unsubscribe }) });
        await env.DB.prepare('UPDATE downloads SET sent_at = ?3 WHERE lead_id = ?1 AND whitepaper = ?2').bind(lead.id, paper.slug, now).run();
      }
    } else {
      const t = await signToken({ k: 'c', l: lead.id, w: paper?.slug, n: wantsNewsletter ? 1 : 0, v: visitor, e: now + 7 * DAY }, secret);
      const link = `${site}/api/confirm?t=${t}`;
      await sendMail(env, { to: email, ...confirmEmail({ site, name: lead.name, link, whitepaper: paper?.title }) });
      if (dev) dev.confirm = link;
    }
  } catch (e) {
    console.error('subscribe email failed', e);
    return fail(502, 'We could not send the email just now. Please try again shortly.');
  }

  return done(dev ? { dev } : {});
};
