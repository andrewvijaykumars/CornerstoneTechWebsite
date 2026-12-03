import type { Env } from './env.ts';

export type Whitepaper = { slug: string; title: string; file: string; draft: boolean };

let cache: { at: number; list: Whitepaper[] } | null = null;

/** Reads the build-time manifest (src/pages/whitepapers/index.json.ts) from the static assets. */
export async function findWhitepaper(env: Env, req: Request, slug: string): Promise<Whitepaper | null> {
  if (!cache || Date.now() - cache.at > 300_000) {
    const res = await env.ASSETS.fetch(new URL('/whitepapers/index.json', req.url));
    const list = res.ok ? ((await res.json()) as Whitepaper[]) : [];
    cache = { at: Date.now(), list };
  }
  const wp = cache.list.find((w) => w.slug === slug);
  if (!wp || (wp.draft && env.ALLOW_DRAFTS !== '1')) return null;
  return wp;
}
