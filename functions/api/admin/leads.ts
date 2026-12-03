import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { decayed, tierOf } from '../../../server/scoring.ts';
import type { LeadRow } from '../../../server/leads.ts';

export const onRequestGet = async ({ request, env }: Ctx) => {
  const q = new URL(request.url).searchParams;
  const search = (q.get('q') ?? '').trim().slice(0, 100);
  const status = ['pending', 'confirmed', 'unsubscribed'].includes(q.get('status') ?? '') ? q.get('status') : null;
  const tier = ['hot', 'warm', 'cold'].includes(q.get('tier') ?? '') ? q.get('tier') : null;
  const like = `%${search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

  const { results } = await env.DB.prepare(
    `SELECT id, email, name, company, status, newsletter, score, source, medium, campaign, referrer, created_at, confirmed_at, last_activity
     FROM leads
     WHERE (?1 IS NULL OR status = ?1)
       AND (?2 = '' OR email LIKE ?3 ESCAPE '\\' OR name LIKE ?3 ESCAPE '\\' OR company LIKE ?3 ESCAPE '\\')
     ORDER BY COALESCE(last_activity, created_at) DESC LIMIT 1000`,
  )
    .bind(status, search, like)
    .all<LeadRow>();

  const now = Date.now();
  const leads = results
    .map((l) => {
      const score = decayed(l.score, l.last_activity, now);
      return { ...l, score, tier: tierOf(score) };
    })
    .filter((l) => !tier || l.tier === tier)
    .sort((a, b) => b.score - a.score || (b.last_activity ?? 0) - (a.last_activity ?? 0));

  return json({ leads });
};
