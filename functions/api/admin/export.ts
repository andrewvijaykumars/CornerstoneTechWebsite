import type { Ctx } from '../../../server/env.ts';
import { secure } from '../../../server/http.ts';
import { decayed, tierOf } from '../../../server/scoring.ts';
import type { LeadRow } from '../../../server/leads.ts';

// Neutralises spreadsheet formula injection and quotes every field.
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : '');

export const onRequestGet = async ({ env }: Ctx) => {
  const { results } = await env.DB.prepare(
    `SELECT l.*, (SELECT GROUP_CONCAT(whitepaper, ' ') FROM downloads d WHERE d.lead_id = l.id) AS whitepapers
     FROM leads l ORDER BY l.created_at DESC`,
  ).all<LeadRow & { whitepapers: string | null }>();

  const now = Date.now();
  const header = ['email', 'name', 'company', 'status', 'newsletter', 'score', 'tier', 'whitepapers', 'source', 'medium', 'campaign', 'referrer', 'landing', 'created', 'confirmed', 'last_activity'];
  const rows = results.map((l) => {
    const score = decayed(l.score, l.last_activity, now);
    return [l.email, l.name, l.company, l.status, l.newsletter ? 'yes' : 'no', score, tierOf(score), l.whitepapers, l.source, l.medium, l.campaign, l.referrer, l.landing, iso(l.created_at), iso(l.confirmed_at), iso(l.last_activity)]
      .map(cell)
      .join(',');
  });
  const csv = `\uFEFF${header.join(',')}\r\n${rows.join('\r\n')}\r\n`;
  const date = new Date().toISOString().slice(0, 10);
  return secure(new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="cornerstone-leads-${date}.csv"` } }));
};
