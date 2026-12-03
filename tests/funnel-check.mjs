// Browser check of the whitepaper funnel against `wrangler pages dev` on :8788.
import { chromium } from '@playwright/test';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8788';
const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) errors.push(`console: ${m.text()}`);
});
const beacons = [];
page.on('request', (r) => r.url().endsWith('/api/track') && beacons.push(r.postData()));

await page.goto(`${BASE}/whitepapers/ai-readiness-playbook/`);
await page.waitForTimeout(1500);
const token = await page.waitForFunction(() => document.querySelector('input[name="cf-turnstile-response"]')?.value, null, { timeout: 20000 }).then(() => true).catch(() => false);
console.log('turnstile token issued:', token);
await page.fill('input[name=name]', 'Browser Test');
await page.fill('input[name=email]', `browser-${Date.now()}@example.org`);
await page.check('input[name=consent_whitepaper]');
await page.screenshot({ path: 'test-results/whitepaper-form.png', fullPage: false });
await page.click('.lead-form button[type=submit]');
await page.waitForSelector('.lead-form.is-done', { timeout: 15000 });
console.log('form result:', await page.textContent('.lead-form.is-done'));
await page.screenshot({ path: 'test-results/whitepaper-done.png' });

await page.goto(`${BASE}/admin/`);
await page.waitForSelector('[data-leads] tr', { timeout: 10000 });
console.log('admin rows:', await page.locator('[data-leads] tr').count());
await page.screenshot({ path: 'test-results/admin.png', fullPage: true });

console.log('beacons:', beacons.length, beacons[0]);
console.log('errors:', errors);
await browser.close();
