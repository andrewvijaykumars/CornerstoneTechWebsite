import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signToken, verifyToken, DAY } from '../tokens.ts';
import { scoreOf, decayed, tierOf, WEIGHTS } from '../scoring.ts';
import { cleanEmail, cleanText, isBusinessEmail, isPath, isSlug, isVisitorId, esc } from '../validate.ts';

const SECRET = 'unit-test-secret-0123456789abcdef-xyz';

test('tokens round-trip and reject tampering, wrong kind and expiry', async () => {
  const now = Date.now();
  const t = await signToken({ k: 'c', l: 42, w: 'ai-playbook', n: 1, e: now + DAY }, SECRET);
  assert.deepEqual(await verifyToken(t, SECRET, 'c', now), { k: 'c', l: 42, w: 'ai-playbook', n: 1, e: now + DAY });
  assert.equal(await verifyToken(t, SECRET, 'd', now), null, 'wrong kind');
  assert.equal(await verifyToken(t, `${SECRET}-other`, 'c', now), null, 'wrong secret');
  assert.equal(await verifyToken(t, SECRET, 'c', now + 2 * DAY), null, 'expired');
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ k: 'c', l: 1, e: now + DAY })).toString('base64url');
  assert.equal(await verifyToken(`${forged}.${sig}`, SECRET, 'c', now), null, 'tampered payload');
  assert.equal(await verifyToken(`${body}.`, SECRET, 'c', now), null, 'missing signature');
  assert.equal(await verifyToken('garbage', SECRET, 'c', now), null);
  assert.equal(await verifyToken(null, SECRET, 'c', now), null);
});

test('tokens without expiry stay valid (unsubscribe links)', async () => {
  const t = await signToken({ k: 'u', l: 7 }, SECRET);
  assert.equal((await verifyToken(t, SECRET, 'u', Date.now() + 3650 * DAY))?.l, 7);
});

test('short secrets are refused', async () => {
  await assert.rejects(() => signToken({ k: 'u', l: 1 }, 'short'));
});

const none = { reads: 0, downloads: 0, sessions: 0, solutionPages: 0, contactIntent: 0, newsletter: false, businessEmail: false };

test('scoring applies weights and caps', () => {
  assert.equal(scoreOf(none), 0);
  assert.equal(scoreOf({ ...none, reads: 3 }), 3 * WEIGHTS.read);
  assert.equal(scoreOf({ ...none, reads: 100 }), WEIGHTS.readCap);
  assert.equal(scoreOf({ ...none, sessions: 1 }), 0, 'first visit is not a return visit');
  assert.equal(scoreOf({ ...none, sessions: 3 }), 2 * WEIGHTS.returnVisit);
  assert.equal(scoreOf({ ...none, contactIntent: 5 }), WEIGHTS.contactIntent, 'contact intent counts once');
  assert.equal(scoreOf({ ...none, downloads: 1, newsletter: true, businessEmail: true }), WEIGHTS.download + WEIGHTS.newsletter + WEIGHTS.businessEmail);
});

test('tiers and decay', () => {
  assert.equal(tierOf(0), 'cold');
  assert.equal(tierOf(10), 'warm');
  assert.equal(tierOf(25), 'hot');
  const now = Date.now();
  assert.equal(decayed(30, now, now), 30);
  assert.equal(decayed(30, now - 95 * DAY, now), 27);
  assert.equal(decayed(2, now - 400 * DAY, now), 0);
  assert.equal(decayed(12, null, now), 12);
});

test('validation helpers', () => {
  assert.equal(cleanEmail('  Priya@Example.COM '), 'priya@example.com');
  for (const bad of ['', 'no-at', 'a@b', 'a b@c.com', '<x>@y.com', 'a@-x.com', 'x'.repeat(250) + '@a.com', 42]) assert.equal(cleanEmail(bad), null, String(bad));
  assert.equal(cleanText('  Ravi\n\t <b>Kumar</b> '), 'Ravi b Kumar /b');
  assert.equal(cleanText('   '), null);
  assert.equal(cleanText('x'.repeat(500), 10)?.length, 10);
  assert.ok(isSlug('ai-readiness-playbook'));
  assert.ok(!isSlug('../etc/passwd'));
  assert.ok(isVisitorId('3f2a1b4c-1d2e-4f5a-8b9c-0d1e2f3a4b5c'));
  assert.ok(!isVisitorId('not-a-uuid'));
  assert.ok(isPath('/insights/agentic-ai/'));
  assert.ok(!isPath('https://evil.example/'));
  assert.ok(!isPath('/a"b'));
  assert.ok(isBusinessEmail('ceo@acme.co.in'));
  assert.ok(!isBusinessEmail('someone@gmail.com'));
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});
