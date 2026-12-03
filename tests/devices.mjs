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

  // Mobile navigation: open the menu, every link must be reachable and clickable, Escape closes.
  const toggle = page.locator('.nav__toggle');
  await page.goto(BASE + '/about/');
  await page.waitForTimeout(1200);
  if (await toggle.isVisible()) {
    current = 'menu';
    await toggle.click();
    await page.waitForTimeout(1200);
    const menu = await page.evaluate(() => {
      const res = [];
      for (const a of document.querySelectorAll('#nav-links a')) {
        const r = a.getBoundingClientRect();
        if (r.bottom > innerHeight || r.top < 0) res.push(`menu link off-screen: ${a.textContent.trim()}`);
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit && hit !== a && !a.contains(hit)) res.push(`menu link covered: ${a.textContent.trim()} by ${hit.tagName.toLowerCase()}.${hit.className}`);
      }
      return { open: document.documentElement.classList.contains('menu-open'), res };
    });
    if (!menu.open) add(name, 'menu', 'menu did not open');
    for (const m of menu.res) add(name, 'menu', m);
    if (SHOTS) {
      shooting = true;
      await page.screenshot({ path: `test-results/devices/${name.replace(/[^\w]+/g, '_')}_menu.png`, caret: 'initial' });
      await page.waitForTimeout(200);
      shooting = false;
    }
    await page.locator('#nav-links a[href="/insights/"]').click();
    await page.waitForURL('**/insights/', { timeout: 10000 }).catch(() => add(name, 'menu', 'menu link did not navigate'));
    await page.waitForTimeout(800);
    if (await page.evaluate(() => document.documentElement.classList.contains('menu-open'))) add(name, 'menu', 'menu still open after navigating');
  }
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
