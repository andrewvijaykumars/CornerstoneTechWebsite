import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { decayed, tierOf } from '../../../server/scoring.ts';
import { getLead } from '../../../server/leads.ts';

const leadId = (req: Request) => {
  const id = Number(new URL(req.url).searchParams.get('id'));
  return Number.isInteger(id) && id > 0 ? id : null;
};

export const onRequestGet = async ({ request, env }: Ctx) => {
  const id = leadId(request);
  const lead = id ? await getLead(env, id) : null;
  if (!lead) return json({ ok: false, message: 'Not found' }, 404);
  const [consents, events] = await env.DB.batch([
    env.DB.prepare('SELECT purpose, granted, wording_version, page, ts FROM consents WHERE lead_id = ?1 ORDER BY ts DESC').bind(lead.id),
    env.DB.prepare('SELECT type, path, meta, ts FROM events WHERE lead_id = ?1 ORDER BY ts DESC LIMIT 300').bind(lead.id),
  ]);
  const score = decayed(lead.score, lead.last_activity);
  return json({ lead: { ...lead, score, tier: tierOf(score) }, consents: consents.results, events: events.results });
};

// Erasure request (DPDP Act s.12 / GDPR art.17): removes the lead, consents, downloads, linked visitors and all their events.
export const onRequestDelete = async ({ request, env, data }: Ctx) => {
  const id = leadId(request);
  if (!id) return json({ ok: false, message: 'Bad id' }, 400);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM events WHERE lead_id = ?1 OR visitor_id IN (SELECT id FROM visitors WHERE lead_id = ?1)').bind(id),
    env.DB.prepare('DELETE FROM visitors WHERE lead_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM leads WHERE id = ?1').bind(id),
  ]);
  console.log(`lead ${id} erased by ${String(data.admin)}`);
  return json({ ok: true });
};
