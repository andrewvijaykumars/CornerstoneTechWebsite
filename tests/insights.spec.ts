import { test, expect, type Page } from '@playwright/test';

// Runs against a build made with PUBLIC_SHOW_DRAFTS=1 so the sample article and whitepaper exist.
const ARTICLE = '/insights/agentic-ai-first-step/';
const PAPER = '/whitepapers/ai-readiness-playbook/';

function collect(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return errors;
}

function beacons(page: Page) {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/track')) sent.push(r.url());
  });
  return sent;
}

test('insights listing, article and whitepaper pages render without errors', async ({ page }) => {
  const errors = collect(page);
  await page.goto('/');
  await expect(page.locator('.nav__links a[href="/insights/"]')).toHaveText('Insights');

  await page.goto('/insights/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator(`.post-card a[href="${ARTICLE}"]`)).toHaveCount(1);
  await expect(page.locator(`.post-card a[href="${PAPER}"]`)).toHaveCount(1);
  await expect(page.locator('#subscribe input[name=email]')).toBeVisible();
  await expect(page.locator('a[href="/rss.xml"]')).toBeVisible();

  await page.goto(ARTICLE);
  await expect(page.locator('[data-article] h2').first()).toBeVisible();
  await expect(page.locator(`.offer a[href="${PAPER}"]`)).toBeVisible();
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? '[]');
  expect(ld[0]['@type']).toBe('BlogPosting');

  await page.goto(PAPER);
  await expect(page.locator('.lead-form input[name=name]')).toBeVisible();
  await expect(page.locator('.lead-form input[name=consent_whitepaper]')).toHaveAttribute('required', '');
  await expect(page.locator('.cf-turnstile')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('share links carry UTM tags per network', async ({ page }) => {
  await page.goto(ARTICLE);
  const hrefs = await page.locator('.share a.share__btn').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  expect(hrefs.some((h) => h.startsWith('https://www.linkedin.com/') && decodeURIComponent(h).includes('utm_source=linkedin'))).toBe(true);
  expect(hrefs.some((h) => h.startsWith('https://wa.me/') && decodeURIComponent(h).includes('utm_source=whatsapp'))).toBe(true);
  expect(hrefs.some((h) => h.startsWith('https://x.com/') && decodeURIComponent(h).includes('utm_campaign=agentic-ai-first-step'))).toBe(true);
  const copy = await page.locator('.share [data-copy]').getAttribute('data-copy');
  expect(copy).toContain('utm_source=copy');
});

test('lead form validates before sending', async ({ page }) => {
  await page.goto(PAPER);
  const form = page.locator('.lead-form');
  await form.locator('input[name=name]').fill('Asha');
  await form.locator('input[name=email]').fill('not-an-email');
  await form.locator('button[type=submit]').click();
  await expect(form.locator('.lead-form__status')).toContainText('valid email');
  await form.locator('input[name=email]').fill('asha@example.org');
  await form.locator('button[type=submit]').click();
  await expect(form.locator('.lead-form__status')).toContainText('tick the box');
});

test('page views send a first-party beacon with a visitor id', async ({ page }) => {
  const sent = beacons(page);
  await page.goto('/services/');
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  const vid = await page.evaluate(() => localStorage.getItem('cs-vid'));
  expect(vid).toMatch(/^[0-9a-f-]{36}$/);
});

test('Global Privacy Control disables tracking', async ({ browser }) => {
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  const page = await ctx.newPage();
  const sent = beacons(page);
  await page.goto('/about/');
  await page.waitForTimeout(1200);
  expect(sent).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('cs-vid'))).toBeNull();
  await page.goto('/privacy/');
  await expect(page.locator('[data-track-toggle]')).toBeDisabled();
  await ctx.close();
});

test('privacy page switch turns reading insights off', async ({ page }) => {
  await page.goto('/privacy/');
  const box = page.locator('[data-track-toggle]');
  await box.scrollIntoViewIfNeeded();
  await expect(box).toBeChecked();
  await box.uncheck();
  expect(await page.evaluate(() => localStorage.getItem('cs-track'))).toBe('off');
  const sent = beacons(page);
  await page.goto('/services/');
  await page.waitForTimeout(1200);
  expect(sent).toEqual([]);
});

test('feeds and sitemap', async ({ request }) => {
  const rss = await (await request.get('/rss.xml')).text();
  expect(rss).toContain('<rss');
  expect(rss).toContain(ARTICLE);
  const sm = await (await request.get('/sitemap-0.xml')).text();
  expect(sm).toContain('/insights/');
  expect(sm).not.toContain('/admin/');
  expect(sm).not.toContain('/subscribe/');
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /admin/');
});

test('confirmation page shows the download button only for a valid-looking token', async ({ page }) => {
  await page.goto('/subscribe/confirmed/?d=abc.def');
  await expect(page.locator('[data-download-link]')).toHaveAttribute('href', '/api/download?t=abc.def');
  await page.goto('/subscribe/confirmed/?d=<script>');
  await expect(page.locator('[data-download-box]')).toBeHidden();
});
