// Makes the editor installable as its own app ("Cornerstone Tech", scope /cms/). The site-wide service worker
// serves an offline notice for the editor but never caches it, so content is always fresh.
if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}
