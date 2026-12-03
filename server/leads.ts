import type { Env } from './env.ts';
import { scoreOf, decayed, tierOf } from './scoring.ts';
import { isBusinessEmail } from './validate.ts';
import { alertEmail, sendMail } from './email.ts';

export type LeadRow = {
  id: number;
  email: string;
  name: string | null;
  company: string | null;
  status: 'pending' | 'confirmed' | 'unsubscribed';
  newsletter: number;
  score: number;
  hot_alerted: number;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  referrer: string | null;
  landing: string | null;
  created_at: number;
  confirmed_at: number | null;
  last_activity: number | null;
};

export const siteUrl = (env: Env, req: Request) => (env.SITE_URL || new URL(req.url).origin).replace(/\/$/, '');

export async function getLead(env: Env, id: number): Promise<LeadRow | null> {
  return env.DB.prepare('SELECT * FROM leads WHERE id = ?1').bind(id).first<LeadRow>();
}

/** Attaches an anonymous visitor (and its past events) to a confirmed lead. */
export async function linkVisitor(env: Env, leadId: number, visitorId: string) {
  const lead = await env.DB.prepare('SELECT source FROM leads WHERE id = ?1').bind(leadId).first<{ source: string | null }>();
  await env.DB.batch([
    env.DB.prepare('UPDATE visitors SET lead_id = ?1 WHERE id = ?2').bind(leadId, visitorId),
    env.DB.prepare('UPDATE events SET lead_id = ?1 WHERE visitor_id = ?2 AND lead_id IS NULL').bind(leadId, visitorId),
  ]);
  // Copy first-touch attribution onto the lead if it has none.
  if (lead && !lead.source) {
    await env.DB.prepare(
      `UPDATE leads SET (source, medium, campaign, referrer, landing) =
         (SELECT source, medium, campaign, referrer, landing FROM visitors WHERE id = ?2)
       WHERE id = ?1 AND source IS NULL`,
    )
      .bind(leadId, visitorId)
      .run();
  }
}

/** Recomputes a lead's score from raw activity, and emails an alert the first time it turns hot. */
export async function rescore(env: Env, req: Request, leadId: number, now = Date.now()): Promise<number> {
  const lead = await getLead(env, leadId);
  if (!lead) return 0;
  const stats = await env.DB.prepare(
    `SELECT
       COUNT(DISTINCT CASE WHEN type = 'read' THEN path END) AS reads,
       COUNT(DISTINCT CASE WHEN type = 'download' THEN meta END) AS downloads,
       COUNT(DISTINCT CASE WHEN type = 'view' AND (path GLOB '/services/?*/' OR path GLOB '/industries/?*/') THEN path END) AS solution_pages,
       SUM(CASE WHEN type = 'cta' OR (type = 'view' AND path = '/contact/') THEN 1 ELSE 0 END) AS contact,
       MAX(ts) AS last_ts
     FROM events WHERE lead_id = ?1`,
  )
    .bind(leadId)
    .first<{ reads: number; downloads: number; solution_pages: number; contact: number | null; last_ts: number | null }>();
  const visits = await env.DB.prepare('SELECT COALESCE(SUM(sessions), 0) AS sessions FROM visitors WHERE lead_id = ?1').bind(leadId).first<{ sessions: number }>();

  const score = scoreOf({
    reads: stats?.reads ?? 0,
    downloads: stats?.downloads ?? 0,
    sessions: visits?.sessions ?? 0,
    solutionPages: stats?.solution_pages ?? 0,
    contactIntent: stats?.contact ?? 0,
    newsletter: lead.newsletter === 1,
    businessEmail: isBusinessEmail(lead.email),
  });
  const last = Math.max(stats?.last_ts ?? 0, lead.confirmed_at ?? 0) || null;
  await env.DB.prepare('UPDATE leads SET score = ?2, last_activity = ?3, updated_at = ?4 WHERE id = ?1').bind(leadId, score, last, now).run();

  if (lead.status === 'confirmed' && !lead.hot_alerted && tierOf(decayed(score, last, now)) === 'hot') {
    await env.DB.prepare('UPDATE leads SET hot_alerted = 1 WHERE id = ?1').bind(leadId).run();
    await notify(env, req, `Hot lead: ${lead.name ?? lead.email}`, lead, score);
  }
  return score;
}

export async function notify(env: Env, req: Request, heading: string, lead: LeadRow, score: number, extra: [string, string][] = []) {
  if (!env.ALERT_TO) return;
  const site = siteUrl(env, req);
  const rows: [string, string][] = [
    ['Name', lead.name ?? '–'],
    ['Email', lead.email],
    ['Company', lead.company ?? '–'],
    ['Score', `${score} (${tierOf(score)})`],
    ['Newsletter', lead.newsletter ? 'Yes' : 'No'],
    ['Source', [lead.source, lead.medium, lead.campaign].filter(Boolean).join(' / ') || lead.referrer || '(direct)'],
    ...extra,
  ];
  try {
    await sendMail(env, { to: env.ALERT_TO, ...alertEmail({ site, heading, rows }) });
  } catch (e) {
    console.error('alert email failed', e);
  }
}
