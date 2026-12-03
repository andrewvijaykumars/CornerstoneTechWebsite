import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';
import { decayed, tierOf } from '../../../server/scoring.ts';

export const onRequestGet = async ({ request, env }: Ctx) => {
  const days = Math.min(400, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 30));
  const now = Date.now();
  const since = now - days * 86_400_000;

  const [traffic, leads, downloads, topPages, sources, scored] = await env.DB.batch([
    env.DB.prepare(
      `SELECT COUNT(DISTINCT visitor_id) AS visitors,
              SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views,
              SUM(CASE WHEN type = 'read' THEN 1 ELSE 0 END) AS reads
       FROM events WHERE ts >= ?1`,
    ).bind(since),
    env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE confirmed_at >= ?1").bind(since),
    env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'download' AND ts >= ?1").bind(since),
    env.DB.prepare(
      `SELECT path, SUM(CASE WHEN type = 'view' THEN 1 ELSE 0 END) AS views, SUM(CASE WHEN type = 'read' THEN 1 ELSE 0 END) AS reads, COUNT(DISTINCT visitor_id) AS visitors
       FROM events WHERE ts >= ?1 AND type IN ('view', 'read') GROUP BY path ORDER BY views DESC LIMIT 15`,
    ).bind(since),
    env.DB.prepare(
      `SELECT COALESCE(source, '') AS source, COALESCE(medium, '') AS medium, COUNT(*) AS visitors
       FROM visitors WHERE first_seen >= ?1 GROUP BY 1, 2 ORDER BY visitors DESC LIMIT 15`,
    ).bind(since),
    env.DB.prepare("SELECT score, last_activity FROM leads WHERE status = 'confirmed'"),
  ]);

  const t = (traffic.results[0] ?? {}) as { visitors?: number; views?: number; reads?: number };
  const hot = (scored.results as { score: number; last_activity: number | null }[]).filter((l) => tierOf(decayed(l.score, l.last_activity, now)) === 'hot').length;

  return json({
    stats: {
      visitors: t.visitors ?? 0,
      views: t.views ?? 0,
      reads: t.reads ?? 0,
      newLeads: (leads.results[0] as { n: number }).n,
      downloads: (downloads.results[0] as { n: number }).n,
      hot,
    },
    topPages: topPages.results,
    sources: sources.results,
  });
};
