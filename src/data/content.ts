import { getCollection, type CollectionEntry } from 'astro:content';

// Drafts show in `astro dev` and in builds made with PUBLIC_SHOW_DRAFTS=1 (used by the test suite), never in production.
export const showDrafts = import.meta.env.DEV || import.meta.env.PUBLIC_SHOW_DRAFTS === '1';

const byDate = <T extends { data: { date: Date } }>(a: T, b: T) => b.data.date.getTime() - a.data.date.getTime();

export async function getPosts(): Promise<CollectionEntry<'blog'>[]> {
  return (await getCollection('blog', (p) => showDrafts || !p.data.draft)).sort(byDate);
}

export async function getWhitepapers(): Promise<CollectionEntry<'whitepapers'>[]> {
  return (await getCollection('whitepapers', (w) => showDrafts || !w.data.draft)).sort(byDate);
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function readingMinutes(body = '') {
  return Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 220));
}

export const formatDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function shareLinks(url: string, title: string, campaign: string) {
  const tag = (source: string) => {
    const u = new URL(url);
    u.searchParams.set('utm_source', source);
    u.searchParams.set('utm_medium', 'social');
    u.searchParams.set('utm_campaign', campaign);
    return u.href;
  };
  const e = encodeURIComponent;
  return [
    { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(tag('linkedin'))}` },
    { id: 'x', label: 'X', href: `https://x.com/intent/post?url=${e(tag('x'))}&text=${e(title)}` },
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${e(`${title} ${tag('whatsapp')}`)}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${e(title)}&body=${e(`I thought you might find this useful:\n\n${tag('email')}`)}` },
  ];
}
