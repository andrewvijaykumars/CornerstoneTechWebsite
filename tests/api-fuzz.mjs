// Robustness fuzz for the Pages Functions: node tests/api-fuzz.mjs [base]  (needs `wrangler pages dev` with .dev.vars)
// Every request must get a deliberate 2xx/3xx/4xx answer: never a 500, a hang, or reflected markup.
const BASE = process.argv[2] || process.env.API_BASE || 'http://127.0.0.1:8789';
const big = 'x'.repeat(70_000);
const evil = `"><script>alert(1)</script>' OR 1=1;--\u0000\u202e`;
const form = (o) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

const cases = [
  ['track: empty body', '/api/track', { method: 'POST', body: '' }],
  ['track: not JSON', '/api/track', { method: 'POST', body: '{{{' }],
  ['track: array', '/api/track', { method: 'POST', body: '[]' }],
  ['track: null', '/api/track', { method: 'POST', body: 'null' }],
  ['track: huge', '/api/track', { method: 'POST', body: big }],
  ['track: evil fields', '/api/track', { method: 'POST', body: JSON.stringify({ v: crypto.randomUUID(), t: 'view', p: '/x/', m: evil, r: evil, u: { s: evil, m: evil, c: evil }, n: 'yes', d: 'NaN' }) }],
  ['track: evil path', '/api/track', { method: 'POST', body: JSON.stringify({ v: crypto.randomUUID(), t: 'view', p: evil }) }],
  ['track: wrong types', '/api/track', { method: 'POST', body: JSON.stringify({ v: 1, t: ['view'], p: { a: 1 } }) }],
  ['track: GET', '/api/track', { method: 'GET' }],
  ['subscribe: empty form', '/api/subscribe', { method: 'POST', body: form({}), headers: { Accept: 'application/json' } }],
  ['subscribe: bad JSON', '/api/subscribe', { method: 'POST', body: '{nope', headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }],
  ['subscribe: huge JSON', '/api/subscribe', { method: 'POST', body: JSON.stringify({ email: big }), headers: { Accept: 'application/json', 'Content-Type': 'application/json' } }],
  ['subscribe: evil values', '/api/subscribe', { method: 'POST', body: form({ kind: 'whitepaper', whitepaper: evil, email: evil, name: evil, consent_whitepaper: '1', 'cf-turnstile-response': 'x' }), headers: { Accept: 'application/json' } }],
  ['subscribe: unknown kind', '/api/subscribe', { method: 'POST', body: form({ kind: evil, email: 'a@b.co' }), headers: { Accept: 'application/json' } }],
  ['subscribe: no-JS form error path', '/api/subscribe', { method: 'POST', body: form({ kind: 'newsletter' }) }],
  ['subscribe: odd content type', '/api/subscribe', { method: 'POST', body: 'a=b', headers: { 'Content-Type': 'text/xml', Accept: 'application/json' } }],
  ['confirm: no token', '/api/confirm', {}],
  ['confirm: garbage token', `/api/confirm?t=${encodeURIComponent(evil)}`, {}],
  ['confirm: long token', `/api/confirm?t=${'a'.repeat(5000)}.${'b'.repeat(50)}`, {}],
  ['download: forged token', '/api/download?t=eyJrIjoiZCIsImwiOjEsInciOiJhaS1yZWFkaW5lc3MtcGxheWJvb2sifQ.AAAA', {}],
  ['download: no token', '/api/download', {}],
  ['unsubscribe: GET evil', `/api/unsubscribe?t=${encodeURIComponent(evil)}`, {}],
  ['unsubscribe: POST empty', '/api/unsubscribe', { method: 'POST', body: '' }],
  ['unsubscribe: one-click bad token', '/api/unsubscribe?t=x.y', { method: 'POST', body: form({ 'List-Unsubscribe': 'One-Click' }) }],
  ['admin lead: bad id', '/api/admin/lead?id=-1', {}],
  ['admin lead: text id', `/api/admin/lead?id=${encodeURIComponent(evil)}`, {}],
  ['admin leads: evil search', `/api/admin/leads?q=${encodeURIComponent(evil + '%_\\')}&tier=${encodeURIComponent(evil)}&status=${encodeURIComponent(evil)}`, {}],
  ['admin summary: silly days', '/api/admin/summary?days=99999999', {}],
  ['admin upload: bad key', `/api/admin/upload?key=${encodeURIComponent('../../etc/passwd')}`, { method: 'PUT', body: '%PDF-x' }],
  ['admin upload: not a PDF', '/api/admin/upload?key=whitepapers/x.pdf', { method: 'PUT', body: '<html>', headers: { 'Content-Type': 'application/pdf' } }],
  ['admin upload: cross-site', '/api/admin/upload?key=whitepapers/x.pdf', { method: 'PUT', body: '%PDF-x', headers: { Origin: 'https://evil.example' } }],
  ['cms callback: no state', '/api/cms/callback?code=x', {}],
  ['cms callback: evil', `/api/cms/callback?code=${encodeURIComponent(evil)}&state=${encodeURIComponent(evil)}`, {}],
  ['dev outbox on other host', '/api/dev/outbox', { headers: { Host: 'cornerstonetech.co.in' } }],
  ['unknown api route', '/api/nope', {}],
];

let failed = 0;
for (const [name, path, init] of cases) {
  try {
    const res = await fetch(BASE + path, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...init });
    const text = await res.text();
    const reflected = text.includes('<script>alert(1)</script>');
    const ok = res.status < 500 && !reflected;
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${String(res.status).padEnd(3)} ${name}${reflected ? '  (REFLECTED MARKUP)' : ''}`);
  } catch (e) {
    failed++;
    console.log(`✗ ERR ${name}: ${e.message}`);
  }
}
console.log(failed ? `\n${failed} case(s) failed` : `\nAll ${cases.length} hostile requests handled safely.`);
process.exit(failed ? 1 : 0);
