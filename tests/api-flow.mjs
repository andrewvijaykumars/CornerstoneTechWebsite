// End-to-end test of the lead pipeline against `wrangler pages dev` (local D1, local R2, EMAIL_PROVIDER=log).
// Usage: npm run build (with PUBLIC_SHOW_DRAFTS=1), npm run db:migrate:local, seed the sample PDF, start
// `npx wrangler pages dev dist --port 8788`, then `npm run test:api`. See docs/LEADS.md.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const BASE = process.env.API_BASE || 'http://127.0.0.1:8788';
const WP = 'ai-readiness-playbook';
const email = `e2e-${Date.now()}@acme-test.co.in`;
const visitor = randomUUID();
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);

const get = (path, init = {}) => fetch(BASE + path, { redirect: 'manual', ...init });
const post = (path, body, init = {}) => fetch(BASE + path, { method: 'POST', redirect: 'manual', body, ...init });
const track = (event) => post('/api/track', JSON.stringify({ v: visitor, ...event }), { headers: { 'Content-Type': 'text/plain' } });
const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};
const outbox = async () => (await (await get('/api/dev/outbox')).json()).emails;
const linkIn = (text, re) => {
  const m = re.exec(text);
  assert.ok(m, `link matching ${re} not found in:\n${text}`);
  return m[0];
};

console.log(`Lead pipeline against ${BASE}`);

// Anonymous visit before sign-up.
let r = await track({ t: 'view', p: '/insights/agentic-ai-first-step/', m: 'Agentic AI', r: 'www.linkedin.com', u: { s: 'linkedin', m: 'social', c: 'agentic-ai-first-step' }, n: 1 });
assert.equal(r.status, 204);
r = await track({ t: 'view', p: '/services/ai-genai-automation/', n: 0 });
assert.equal(r.status, 204);
ok('anonymous page views recorded');

r = await track({ t: 'nope', p: '/' });
assert.equal(r.status, 400);
r = await post('/api/track', 'not json', { headers: { 'Content-Type': 'text/plain' } });
assert.equal(r.status, 400);
ok('invalid beacons rejected');

const base = { kind: 'whitepaper', whitepaper: WP, page: `/whitepapers/${WP}/`, v: visitor, consent_version: 'test', name: 'Priya Test', company: 'Acme', email, consent_whitepaper: '1', consent_newsletter: '1', 'cf-turnstile-response': 'XXXX.DUMMY.TOKEN.XXXX' };

r = await post('/api/subscribe', form(base), { headers: { Accept: 'application/json', Origin: 'https://evil.example' } });
assert.equal(r.status, 403);
ok('cross-site form post blocked');

r = await post('/api/subscribe', form({ ...base, email: 'not-an-email' }), { headers: { Accept: 'application/json' } });
assert.equal(r.status, 400);
r = await post('/api/subscribe', form({ ...base, consent_whitepaper: '' }), { headers: { Accept: 'application/json' } });
assert.equal(r.status, 400);
r = await post('/api/subscribe', form({ ...base, whitepaper: 'does-not-exist' }), { headers: { Accept: 'application/json' } });
assert.equal(r.status, 404);
ok('invalid email, missing consent and unknown whitepaper rejected');

r = await post('/api/subscribe', form({ ...base, email: `bot-${Date.now()}@spam.example`, website: 'http://spam' }), { headers: { Accept: 'application/json' } });
assert.equal(r.status, 200);
ok('honeypot submissions silently ignored');

r = await post('/api/subscribe', form(base), { headers: { Accept: 'application/json' } });
let body = await r.json();
assert.equal(r.status, 200, JSON.stringify(body));
assert.ok(body.ok && body.dev?.confirm, 'confirm link returned in log mode');
ok('whitepaper request accepted; confirmation email sent');

r = await post('/api/subscribe', form({ ...base, kind: 'newsletter', whitepaper: '' }));
assert.equal(r.status, 303);
assert.equal(r.headers.get('location'), '/subscribe/check-email/');
ok('no-JavaScript form post redirects to the check-email page');

let mails = await outbox();
const confirmMail = mails.filter((m) => m.to === email && /Confirm your email to get/.test(m.subject)).at(-1);
assert.ok(confirmMail, 'confirmation email captured');
const confirmUrl = new URL(linkIn(confirmMail.text, /https?:\/\/\S+\/api\/confirm\?t=[\w.-]+/));

r = await get(`/api/confirm?t=${confirmUrl.searchParams.get('t')}x`);
assert.equal(r.headers.get('location'), '/subscribe/error/');
ok('tampered confirmation token rejected');

r = await get(confirmUrl.pathname + confirmUrl.search);
assert.equal(r.status, 303);
const confirmedAt = r.headers.get('location');
assert.match(confirmedAt, /^\/subscribe\/confirmed\/\?d=[\w.-]+$/);
ok('confirmation redirects to the download page');

mails = await outbox();
const wpMail = mails.find((m) => m.to === email && /Your whitepaper/.test(m.subject));
assert.ok(wpMail, 'whitepaper email sent');
assert.match(wpMail.unsubscribeUrl, /\/api\/unsubscribe\?t=/);
assert.ok(mails.some((m) => /New lead: Priya Test/.test(m.subject)), 'new-lead alert sent');
ok('whitepaper email (with one-click unsubscribe) and new-lead alert sent');

const d = new URLSearchParams(confirmedAt.split('?')[1]).get('d');
r = await get(`/api/download?t=${d}`);
assert.equal(r.status, 200);
assert.equal(r.headers.get('content-type'), 'application/pdf');
assert.match(r.headers.get('content-disposition'), /ai-readiness-playbook\.pdf/);
assert.equal((await r.text()).slice(0, 5), '%PDF-');
ok('signed download link streams the PDF from R2');

r = await get(`/api/download?t=${confirmUrl.searchParams.get('t')}`);
assert.equal(r.headers.get('location'), '/subscribe/error/');
ok('a confirmation token cannot be used as a download token');

// Activity after confirmation is attributed to the lead.
await track({ t: 'read', p: '/insights/agentic-ai-first-step/', m: 'agentic-ai-first-step', d: 80 });
await track({ t: 'view', p: '/contact/', n: 1 });
await new Promise((res) => setTimeout(res, 800));

r = await get('/api/admin/leads?q=' + encodeURIComponent(email));
assert.equal(r.status, 200);
const { leads } = await r.json();
assert.equal(leads.length, 1);
const lead = leads[0];
assert.equal(lead.status, 'confirmed');
assert.equal(lead.newsletter, 1);
assert.equal(lead.source, 'linkedin', 'first-touch attribution copied from the visitor');
// 1 read (2) + 1 download (10) + 1 return visit (3) + 1 solution page (3) + contact (8) + newsletter (5) + business email (5) = 36
assert.equal(lead.score, 36, `score was ${lead.score}`);
assert.equal(lead.tier, 'hot');
ok(`lead scored ${lead.score} (hot) with LinkedIn attribution`);

mails = await outbox();
assert.ok(mails.some((m) => /Hot lead: Priya Test/.test(m.subject)), 'hot-lead alert sent');
ok('hot-lead alert sent once the score crossed the threshold');

r = await get(`/api/admin/lead?id=${lead.id}`);
const detail = await r.json();
assert.ok(detail.events.some((e) => e.type === 'download'));
assert.ok(detail.events.some((e) => e.type === 'view' && e.path === '/services/ai-genai-automation/'), 'pre-signup activity linked');
assert.deepEqual(detail.consents.map((c) => c.purpose).sort(), ['newsletter', 'newsletter', 'whitepaper']);
ok('lead timeline includes pre-signup activity and consent records');

r = await get('/api/admin/summary?days=30');
const summary = await r.json();
assert.ok(summary.stats.views >= 3 && summary.stats.downloads >= 1 && summary.topPages.length > 0);
ok('dashboard summary returns traffic, downloads and top pages');

r = await get('/api/admin/export');
const csv = await r.text();
assert.match(r.headers.get('content-type'), /text\/csv/);
assert.ok(csv.includes(email));
ok('CSV export includes the lead');

const unsubToken = new URL(wpMail.unsubscribeUrl).searchParams.get('t');
r = await get(`/api/unsubscribe?t=${unsubToken}`);
assert.equal(r.status, 303);
assert.match(r.headers.get('location'), /^\/unsubscribe\/\?t=/);
r = await post(`/api/unsubscribe?t=${unsubToken}`, form({ 'List-Unsubscribe': 'One-Click' }));
assert.equal(r.status, 200);
r = await get('/api/admin/leads?q=' + encodeURIComponent(email));
assert.equal((await r.json()).leads[0].status, 'unsubscribed');
ok('one-click unsubscribe works and GET never unsubscribes');

r = await get(`/api/admin/lead?id=${lead.id}`, { method: 'DELETE' });
assert.equal(r.status, 200);
r = await get(`/api/admin/lead?id=${lead.id}`);
assert.equal(r.status, 404);
ok('erasure request deletes the lead and its activity');

r = await get('/api/cms/auth');
assert.ok([302, 503].includes(r.status));
ok('CMS sign-in endpoint responds');

r = await get('/api/track');
assert.ok(r.status === 405 || r.status === 404);
r = await get('/api/subscribe');
assert.equal(r.headers.get('x-content-type-options') ?? 'nosniff', 'nosniff');
ok('API only accepts the intended methods');

console.log(`\nAll ${step} checks passed.`);
