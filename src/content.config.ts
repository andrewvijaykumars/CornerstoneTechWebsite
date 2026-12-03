import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// The CMS writes an empty string for optional fields left blank; treat that as "not set" so the
// optional date/reference fields still validate instead of failing the whole build.
const blank = (v: unknown) => (v === '' || v === null ? undefined : v);

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string().max(120),
    description: z.string().max(220),
    date: z.coerce.date(),
    updated: z.preprocess(blank, z.coerce.date().optional()),
    author: z.string().default('Cornerstone Team'),
    tags: z.array(z.string()).default([]),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    whitepaper: z.preprocess(blank, reference('whitepapers').optional()),
    draft: z.boolean().default(false),
  }),
});

const whitepapers = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/whitepapers' }),
  schema: z.object({
    title: z.string().max(140),
    summary: z.string().max(260),
    date: z.coerce.date(),
    pages: z.number().int().positive().optional(),
    topics: z.array(z.string()).default([]),
    cover: z.string().optional(),
    // Object key of the PDF in the private R2 bucket (upload it from /admin/ or the Cloudflare dashboard).
    file: z.string().regex(/^[A-Za-z0-9_./-]+[.]pdf$/, 'Must be a .pdf object key'),
    takeaways: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog, whitepapers };
