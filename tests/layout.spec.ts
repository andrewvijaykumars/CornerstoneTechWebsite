import { test, expect } from '@playwright/test';

// Regression tests for overlay and layout bugs found in the cross-device sweep (tests/devices.mjs).

test('collapsed FAQ answers are hidden from keyboard and pointer', async ({ page }) => {
  await page.goto('/');
  const item = page.locator('[data-faq]').first();
  await item.scrollIntoViewIfNeeded();
  const answer = item.locator('.faq__a');
  await expect(answer).toHaveCSS('visibility', 'hidden');
  await item.locator('.faq__q').click();
  await expect(answer).toHaveCSS('visibility', 'visible');
});

test('the service worker updates silently, without a covering "new version" prompt', async ({ page }) => {
  await page.goto('/about/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.locator('.toast.is-open')).toHaveCount(0);
  const sw = await (await page.request.get('/sw.js')).text();
  expect(sw).toContain('self.skipWaiting()');
});

test('toast text uses the available width instead of a narrow column', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  await page.goto('/contact/');
  const copy = page.locator('.letter [data-copy]');
  await copy.scrollIntoViewIfNeeded();
  await copy.tap();
  const toast = page.locator('.toast.is-open');
  await expect(toast).toBeVisible();
  await page.waitForTimeout(700);
  const box = await toast.boundingBox();
  const lines = await toast.locator('span').evaluate((s) => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)));
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(lines).toBe(1);
  await ctx.close();
});

test('mobile menu covers the whole screen after scrolling (frosted header must not clip it)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('/about/');
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 1600));
  await page.waitForTimeout(600);
  await page.evaluate(() => scrollTo(0, 1300));
  await page.waitForTimeout(900);
  await expect(page.locator('.nav')).toHaveClass(/is-scrolled/);
  await page.locator('.nav__toggle').tap();
  await page.waitForTimeout(1300);
  const r = await page.locator('#nav-links').boundingBox();
  expect(r!.y).toBeLessThanOrEqual(1);
  expect(r!.height).toBeGreaterThanOrEqual(843);
  for (const a of await page.locator('#nav-links a').all()) await expect(a).toBeInViewport({ ratio: 1 });
  await page.locator('.nav__toggle').tap();
  await expect(page.locator('html')).not.toHaveClass(/menu-open/);
  await ctx.close();
});

test('back to top returns to the top of the page', async ({ page }) => {
  await page.goto('/about/');
  await page.waitForTimeout(800);
  await page.evaluate(() => scrollTo(0, 2500));
  const btn = page.locator('.to-top');
  await expect(btn).toHaveClass(/is-on/);
  await btn.click();
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 4000 }).toBeLessThan(5);
});

test('mobile menu fits a short landscape phone and every link is reachable', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('/about/');
  await page.locator('.nav__toggle').tap();
  await page.waitForTimeout(1200);
  const outside = await page.evaluate(() =>
    [...document.querySelectorAll('#nav-links a')].filter((a) => {
      const r = a.getBoundingClientRect();
      return r.top < 0 || r.bottom > innerHeight;
    }).map((a) => a.textContent?.trim()),
  );
  expect(outside).toEqual([]);
  await ctx.close();
});

test('the mobile dock steps aside while a form field is focused', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/privacy/');
  await page.evaluate(() => scrollTo(0, innerHeight * 1.5));
  const dock = page.locator('.dock');
  await expect(dock).toHaveClass(/is-on/);
  await page.evaluate(() => {
    const i = document.createElement('input');
    i.id = 'probe';
    i.style.cssText = 'position:fixed;top:50%;left:10px';
    document.querySelector('main')!.append(i);
    i.focus();
  });
  await expect(dock).not.toHaveClass(/is-on/);
  await page.evaluate(() => (document.getElementById('probe') as HTMLInputElement).blur());
  await expect(dock).toHaveClass(/is-on/);
  await ctx.close();
});

test('the dock does not cover lead forms', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/insights/');
  await page.locator('#subscribe').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await expect(page.locator('.dock')).not.toHaveClass(/is-on/);
  await ctx.close();
});
