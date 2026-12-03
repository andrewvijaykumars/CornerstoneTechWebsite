// Intensive cross-device check: node tests/devices.mjs [baseURL]
// Loads every page on phones, tablets, laptops, desktops and TVs across Chromium (Edge), WebKit (Safari engine) and
// Firefox with full motion, scrolls through each page and reports anything covering interactive elements (overlays),
// a preloader that never clears, horizontal overflow, console/page errors and broken mobile navigation.
import { chromium, webkit, firefox, devices } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';

const BASE = process.argv[2] || 'https://127.0.0.1:8788';
if (BASE.includes('127.0.0.1')) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // local self-signed certificate
const QUICK = process.env.QUICK === '1';
const SHOTS = process.env.SHOTS !== '0';
const engines = { chromium: () => chromium.launch({ channel: 'msedge' }), webkit: () => webkit.launch(), firefox: () => firefox.launch() };

const d = (name, over = {}) => ({ ...devices[name], ...over });
const desk = (w, h, extra = {}) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, ...extra });
const profiles = [
  ['iPhone SE', 'webkit', d('iPhone SE')],
  ['iPhone 15', 'webkit', d('iPhone 15')],
  ['iPhone 15 Pro Max', 'webkit', d('iPhone 15 Pro Max')],
  ['iPhone 15 landscape', 'webkit', d('iPhone 15 landscape')],
  ['Pixel 7', 'chromium', d('Pixel 7')],
  ['Galaxy S9+', 'chromium', d('Galaxy S9+')],
  ['Galaxy S8 (360)', 'chromium', d('Galaxy S8')],
  ['Pixel 7 landscape', 'chromium', d('Pixel 7 landscape')],
  ['iPad Mini', 'webkit', d('iPad Mini')],
  ['iPad Mini landscape', 'webkit', d('iPad Mini landscape')],
  ['iPad Pro 11', 'webkit', d('iPad Pro 11')],
  ['Galaxy Tab S4', 'chromium', d('Galaxy Tab S4')],
  ['Laptop 1280 Edge', 'chromium', desk(1280, 720)],
  ['Laptop 1366 Firefox', 'firefox', desk(1366, 768)],
  ['MacBook 1440 Safari', 'webkit', desk(1440, 900, { deviceScaleFactor: 2 })],
  ['Desktop 1920 Edge', 'chromium', desk(1920, 1080)],
  ['Desktop 1920 Firefox', 'firefox', desk(1920, 1080)],
  ['QHD 2560 Edge', 'chromium', desk(2560, 1440)],
  ['TV 3840 Edge', 'chromium', desk(3840, 2160)],
];

const sm = await (await fetch(`${BASE}/sitemap-0.xml`)).text();
let urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
urls.push('/subscribe/check-email/', '/subscribe/confirmed/?d=abc.def', '/unsubscribe/?t=abc.def', '/nope-404/');
if (QUICK) urls = urls.filter((u) => /^\/($|insights|whitepapers|contact|services\/$|about|privacy)/.test(u) || u.includes('404'));

const issues = [];
const add = (profile, url, msg) => issues.push({ profile, url, msg });

// Runs in the page: scroll through and find interactive elements that are covered by something else.
async function scanPage(page) {
  return page.evaluate(async () => {
    const out = new Set();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const html = document.documentElement;
    const label = (el) => {
      if (!el) return 'null';
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`;
    };
    const visible = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.6) return false;
        if (n.inert || n.hidden) return false;
      }
      return true;
    };
    const navH = document.querySelector('.nav')?.getBoundingClientRect().height ?? 0;
    const fixedBottom = () => {
      let h = 0;
      for (const sel of ['.dock', '.to-top']) {
        const el = document.querySelector(sel);
        if (el && el.classList.contains('is-on')) h = Math.max(h, innerHeight - el.getBoundingClientRect().top);
      }
      return h;
    };
    if (html.scrollWidth > innerWidth + 1) out.add(`horizontal overflow ${html.scrollWidth}px > ${innerWidth}px`);
    const total = html.scrollHeight;
    const steps = Math.min(40, Math.ceil(total / (innerHeight * 0.8)) + 1);
    for (let i = 0; i < steps; i++) {
      window.scrollTo(0, Math.min(i * innerHeight * 0.8, total));
      await sleep(450);
      const bottomGuard = fixedBottom();
      for (const el of document.querySelectorAll('main a[href], main button, main input:not([type=hidden]), main select, main textarea, footer a[href], footer button')) {
        if (el.closest('.lead-form__hp, .sr-only, .marquee, .kinetic, [aria-hidden="true"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (cx < 0 || cx > innerWidth || cy < navH + 4 || cy > innerHeight - bottomGuard - 4) continue;
        if (!visible(el)) continue;
        const hit = document.elementFromPoint(cx, cy);
        if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
        // Card links deliberately stretch over their card.
        if (hit.closest('.post-card') && hit.classList.contains('post-card__link')) continue;
        if (el.closest('label') && el.closest('label') === hit.closest('label')) continue;
        out.add(`covered: ${label(el)} "${(el.textContent || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 28)}" by ${label(hit)}${hit.closest('[class]') && hit.closest('[class]') !== hit ? ' in ' + label(hit.closest('[class]')) : ''}`);
      }
    }
    window.scrollTo(0, 0);
    return [...out];
  });
}

const summary = [];
const only = process.env.PROFILES ? new RegExp(process.env.PROFILES, 'i') : null;
const outName = process.env.OUT || 'devices';
await mkdir('test-results/devices', { recursive: true });
for (const [name, engine, ctxOpts] of profiles.filter(([n, e]) => !only || only.test(`${n} ${e}`))) {
  const t0 = Date.now();
  const browser = await engines[engine]();
  const opts = { ...ctxOpts, ignoreHTTPSErrors: true };
  if (engine === 'firefox') delete opts.isMobile;
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP violation ${e.violatedDirective} blocked=${e.blockedURI} at ${e.sourceFile}:${e.lineNumber} sample=${e.sample}`));
  });
  const page = await ctx.newPage();
  let current = '';
  // Playwright's WebKit screenshots inject a <style>, which the site's CSP (correctly) blocks; ignore messages raised while shooting.
  let shooting = false;
  page.on('pageerror', (e) => add(name, current, `pageerror: ${e.message.slice(0, 160)}`));
  page.on('console', (m) => {
    if (shooting) return;
    const t = m.text();
    if ((m.type() === 'error' || /Content Security Policy|Refused to/.test(t)) && !/challenges\.cloudflare\.com|turnstile|Private Access Token|Failed to load resource: the server responded with a status of 404|error occurred when fetching the script/i.test(t)) add(name, current, `console: ${t.slice(0, 160)}`);
  });
  for (const u of urls) {
    current = u;
    try {
      const res = await page.goto(BASE + u, { waitUntil: 'load', timeout: 45000 });
      if (!res || (res.status() >= 400 && !u.includes('404'))) add(name, u, `HTTP ${res?.status()}`);
      await page.waitForTimeout(u === '/' ? 5200 : 1500);
      const state = await page.evaluate(() => {
        const h = document.documentElement;
        const loader = document.querySelector('.loader');
        const ls = loader ? getComputedStyle(loader) : null;
        const blocking = ls && ls.display !== 'none' && ls.visibility !== 'hidden' && Number(ls.opacity) > 0.05 && ls.pointerEvents !== 'none';
        return { ready: h.classList.contains('ready'), preload: h.classList.contains('preload'), failsafe: h.classList.contains('failsafe'), loader: !!blocking, menu: h.classList.contains('menu-open') };
      });
      if (!state.ready) add(name, u, 'page never became ready (main script did not boot)');
      if (state.preload || state.loader) add(name, u, 'intro overlay still covering the page');
      if (state.failsafe) add(name, u, 'failsafe triggered (motion failed to start)');
      for (const m of await scanPage(page)) add(name, u, m);
      if (SHOTS && ['/', '/insights/', '/contact/', '/whitepapers/ai-readiness-playbook/', '/insights/agentic-ai-first-step/'].includes(u)) {
        await page.waitForTimeout(300);
        shooting = true;
        await page.screenshot({ path: `test-results/devices/${name.replace(/[^\w]+/g, '_')}${u.replace(/[^\w]+/g, '_')}.png`, caret: 'initial' });
        await page.waitForTimeout(200);
        shooting = false;
      }
    } catch (e) {
      add(name, u, `error: ${e.message.split('\n')[0].slice(0, 160)}`);
    }
  }

  // ---------- Feature checks (every profile) ----------
  const check = async (label, fn) => {
    current = label;
    const t = Date.now();
    try {
      const problem = await fn();
      if (process.env.TIMING) console.log(`  ${name} ${label} ${Date.now() - t}ms`);
      if (problem) add(name, label, problem);
    } catch (e) {
      add(name, label, `failed: ${e.message.split('\n')[0].slice(0, 160)}`);
    }
  };
  const open = async (u, wait = 1200) => {
    await page.goto(BASE + u, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(wait);
  };
  const scrollTo = (y) => page.evaluate((y) => window.scrollTo(0, y), y);
  const isOpen = () => page.evaluate(() => document.documentElement.classList.contains('menu-open'));
  const toggle = page.locator('.nav__toggle');

  // Mobile menu: must cover the whole screen and expose every link, at the top AND after scrolling (frosted header).
  const menuState = async (label, u, prep) => {
    await check(label, async () => {
      await open(u, u === '/' ? 5500 : 1200);
      await prep();
      if (!(await toggle.isVisible())) return 'menu button not visible';
      await toggle.click();
      await page.waitForTimeout(1300);
      if (!(await isOpen())) return 'menu did not open';
      const res = await page.evaluate(() => {
        const out = [];
        const panel = document.querySelector('#nav-links');
        const r = panel.getBoundingClientRect();
        if (r.top > 1 || r.left > 1 || r.right < innerWidth - 1 || r.bottom < innerHeight - 1) out.push(`menu panel does not cover the screen: ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} vs ${innerWidth}x${innerHeight}`);
        for (const a of panel.querySelectorAll('a')) {
          const b = a.getBoundingClientRect();
          const label = a.textContent.trim();
          if (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) out.push(`menu link off-screen: ${label}`);
          else {
            const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            if (!hit || (hit !== a && !a.contains(hit))) out.push(`menu link not tappable: ${label} (hit ${hit ? hit.tagName.toLowerCase() + '.' + hit.className : 'nothing'})`);
            if (Number(getComputedStyle(a).opacity) < 0.9) out.push(`menu link not fully shown: ${label}`);
          }
        }
        return out;
      });
      if (SHOTS) {
        shooting = true;
        await page.screenshot({ path: `test-results/devices/${name.replace(/[^\w]+/g, '_')}_${label.replace(/[^\w]+/g, '_')}.png`, caret: 'initial' });
        await page.waitForTimeout(200);
        shooting = false;
      }
      const yBefore = await page.evaluate(() => scrollY);
      await toggle.click();
      await page.waitForTimeout(900);
      if (await isOpen()) res.push('close button did not close the menu');
      const yAfter = await page.evaluate(() => scrollY);
      if (Math.abs(yAfter - yBefore) > 8) res.push(`page jumped ${Math.round(yAfter - yBefore)}px when the menu closed`);
      await toggle.click();
      await page.waitForTimeout(700);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      if (await isOpen()) res.push('Escape did not close the menu');
      return res.join(' | ');
    });
  };
  if (await page.goto(BASE + '/about/').then(() => toggle.isVisible())) {
    await menuState('menu at top', '/about/', async () => {});
    await menuState('menu after scrolling', '/about/', async () => {
      await scrollTo(1600);
      await page.waitForTimeout(700);
      await scrollTo(1300); // scroll up a little so the header slides back in, frosted
      await page.waitForTimeout(900);
    });
    await menuState('menu on scrolled home', '/', async () => {
      await scrollTo(2400);
      await page.waitForTimeout(700);
      await scrollTo(2100);
      await page.waitForTimeout(900);
    });
    await check('menu navigation', async () => {
      await open('/about/');
      await scrollTo(900);
      await page.waitForTimeout(500);
      await scrollTo(700);
      await page.waitForTimeout(800);
      await toggle.click();
      await page.waitForTimeout(1200);
      await page.locator('#nav-links a[href="/insights/"]').click();
      await page.waitForURL('**/insights/', { timeout: 10000 });
      await page.waitForTimeout(800);
      if (await isOpen()) return 'menu still open after navigating';
      if ((await page.evaluate(() => getComputedStyle(document.documentElement).overflow)) === 'hidden') return 'page scroll still locked after navigating';
    });
  }

  await check('faq', async () => {
    await open('/');
    await page.waitForTimeout(4500);
    const q = page.locator('.faq__q').first();
    await q.scrollIntoViewIfNeeded();
    await q.click();
    await page.waitForTimeout(700);
    if ((await q.getAttribute('aria-expanded')) !== 'true') return 'FAQ did not open';
    const vis = await page.locator('.faq__a').first().evaluate((el) => getComputedStyle(el).visibility);
    if (vis !== 'visible') return 'opened FAQ answer is not visible';
  });
  await check('service finder', async () => {
    const tab = page.locator('[data-finder] [role=tab]').nth(2);
    await tab.scrollIntoViewIfNeeded();
    await tab.click();
    if ((await tab.getAttribute('aria-selected')) !== 'true') return 'finder tab did not select';
    if ((await page.locator('.finder__panel[data-active]').count()) !== 1) return 'finder panel not shown';
  });
  await check('industries', async () => {
    const title = page.locator('[data-ind-title]');
    const before = await title.textContent();
    const tab = page.locator('[data-ind] [role=tab]').nth(3);
    await tab.scrollIntoViewIfNeeded();
    await tab.click();
    await page.waitForTimeout(300);
    if ((await title.textContent()) === before) return 'industry tab did not change the panel';
  });
  await check('copy email', async () => {
    await open('/contact/');
    const btn = page.locator('.letter [data-copy]');
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(700);
    if (!(await page.locator('.toast.is-open').count())) return 'no confirmation toast after copying';
    const box = await page.locator('.toast.is-open').boundingBox();
    const vw = await page.evaluate(() => innerWidth);
    if (box.x < 0 || box.x + box.width > vw) return 'toast does not fit the screen';
  });
  await check('back to top', async () => {
    await open('/about/');
    await page.evaluate(() => window.scrollTo(0, Math.max(2500, innerHeight * 1.6)));
    await page.waitForTimeout(800);
    const btn = page.locator('.to-top');
    if (!(await btn.evaluate((el) => el.classList.contains('is-on')))) return 'back-to-top button did not appear';
    await btn.click();
    await page.waitForTimeout(2200);
    const y = await page.evaluate(() => scrollY);
    if (y > 60) return `back-to-top left the page at ${Math.round(y)}px`;
  });
  await check('mobile dock', async () => {
    if (!(await page.evaluate(() => matchMedia('(max-width: 56rem)').matches))) return;
    await open('/about/');
    await scrollTo(1400);
    await page.waitForTimeout(900);
    if (!(await page.locator('.dock').evaluate((el) => el.classList.contains('is-on')))) return 'dock did not appear after scrolling';
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1200);
    if (await page.locator('.dock').evaluate((el) => el.classList.contains('is-on'))) return 'dock still covering the footer';
  });
  await check('share links', async () => {
    await open('/insights/agentic-ai-first-step/');
    const n = await page.locator('.share a.share__btn').count();
    if (n < 4) return `only ${n} share links`;
  });
  await check('lead form validation', async () => {
    await open('/whitepapers/ai-readiness-playbook/');
    const form = page.locator('form.lead-form');
    if (!(await form.count())) return; // forms switched off in this build
    await form.locator('input[name=name]').fill('Test');
    await form.locator('input[name=email]').fill('nope');
    await form.locator('button[type=submit]').scrollIntoViewIfNeeded();
    await form.locator('button[type=submit]').click();
    await page.waitForTimeout(500);
    const msg = await form.locator('.lead-form__status').textContent();
    if (!/valid email/i.test(msg)) return `unexpected validation message: "${msg}"`;
  });
  await check('privacy switch', async () => {
    await open('/privacy/');
    const box = page.locator('[data-track-toggle]');
    await box.scrollIntoViewIfNeeded();
    if (await box.isDisabled()) return;
    await box.click();
    const v = await page.evaluate(() => localStorage.getItem('cs-track'));
    await box.click();
    if (v !== 'off') return 'opt-out was not saved';
  });
  await check('404 page', async () => {
    const res = await page.goto(BASE + '/definitely-missing/');
    if (res.status() !== 404) return `status ${res.status()}`;
    if (!(await page.locator('h1').isVisible())) return 'no heading on 404 page';
  });

  await browser.close();
  const mine = issues.filter((i) => i.profile === name).length;
  summary.push(`${name.padEnd(22)} ${engine.padEnd(8)} ${String(mine).padStart(3)} issue(s)  ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(summary.at(-1));
}

await writeFile(`test-results/${outName}.json`, JSON.stringify(issues, null, 2));
const grouped = new Map();
for (const i of issues) {
  const k = `${i.url} :: ${i.msg}`;
  grouped.set(k, [...(grouped.get(k) ?? []), i.profile]);
}
console.log(`\n${issues.length} issue(s), ${grouped.size} distinct, across ${urls.length} pages x ${profiles.length} profiles`);
for (const [k, v] of [...grouped].sort((a, b) => b[1].length - a[1].length)) console.log(`- ${k}\n    on: ${v.join(', ')}`);
