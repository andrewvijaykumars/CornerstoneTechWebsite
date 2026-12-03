import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts, getWhitepapers } from '../data/content';
import { site } from '../data/site';

export async function GET(context: APIContext) {
  const posts = await getPosts();
  const papers = await getWhitepapers();
  const items = [
    ...posts.map((p) => ({
      title: p.data.title,
      description: p.data.description,
      pubDate: p.data.date,
      link: `/insights/${p.id}/`,
      categories: p.data.tags,
    })),
    ...papers.map((w) => ({
      title: `Whitepaper: ${w.data.title}`,
      description: w.data.summary,
      pubDate: w.data.date,
      link: `/whitepapers/${w.id}/`,
      categories: w.data.topics,
    })),
  ].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());

  return rss({
    title: `${site.name} Insights`,
    description: 'Articles and whitepapers on technology, written for people.',
    site: context.site ?? site.url,
    items,
    customData: '<language>en-in</language>',
  });
}
