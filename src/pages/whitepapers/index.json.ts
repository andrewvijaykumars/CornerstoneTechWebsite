import type { APIRoute } from 'astro';
import { getWhitepapers } from '../../data/content';

// Build-time manifest read by the Pages Functions (via env.ASSETS) to validate requests and find the PDF in R2.
export const GET: APIRoute = async () => {
  const papers = await getWhitepapers();
  const body = papers.map((w) => ({ slug: w.id, title: w.data.title, file: w.data.file, draft: w.data.draft }));
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
