import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://cornerstonetech.co.in',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // External files only, so the CSP can stay free of inline script/style hashes.
    inlineStylesheets: 'never',
  },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  integrations: [sitemap({ filter: (page) => !/\/(404|admin|subscribe|unsubscribe)(\/|$)/.test(new URL(page).pathname) })],
  vite: {
    build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 700 },
  },
});
