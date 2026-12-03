// First-party, cookie-free visitor insight. A random ID lives in localStorage and is only linked to a person
// after they confirm their email through a lead form. Respects Global Privacy Control, Do Not Track and an opt-out switch.
const VID = 'cs-vid';
const OFF = 'cs-track';
const SESSION = 'cs-sid';
const ENDPOINT = '/api/track';

type Nav = Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };

export function trackingAllowed(): boolean {
  const n = navigator as Nav;
  if (n.globalPrivacyControl === true || n.doNotTrack === '1' || n.msDoNotTrack === '1') return false;
  try {
    return localStorage.getItem(OFF) !== 'off';
  } catch {
    return false;
  }
}

export function setTracking(on: boolean) {
  try {
    if (on) localStorage.removeItem(OFF);
    else {
      localStorage.setItem(OFF, 'off');
      localStorage.removeItem(VID);
    }
  } catch {
    /* storage blocked */
  }
}

export function visitorId(): string {
  if (!trackingAllowed()) return '';
  try {
    let id = localStorage.getItem(VID);
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(VID, id);
    }
    return id;
  } catch {
    return '';
  }
}

function newSession(): boolean {
  try {
    if (sessionStorage.getItem(SESSION)) return false;
    sessionStorage.setItem(SESSION, '1');
    return true;
  } catch {
    return false;
  }
}

export function track(type: string, meta = '', extra: Record<string, unknown> = {}) {
  const v = visitorId();
  if (!v || location.pathname.startsWith('/admin')) return;
  const body = JSON.stringify({ v, t: type, p: location.pathname, m: meta.slice(0, 120), ...extra });
  const blob = new Blob([body], { type: 'text/plain' });
  if (!(navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob))) {
    fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
  }
}

function utm() {
  const q = new URLSearchParams(location.search);
  const out: Record<string, string> = {};
  for (const [k, short] of [['utm_source', 's'], ['utm_medium', 'm'], ['utm_campaign', 'c']] as const) {
    const val = q.get(k);
    if (val) out[short] = val.slice(0, 80);
  }
  return out;
}

function externalReferrer(): string {
  if (!document.referrer) return '';
  try {
    const r = new URL(document.referrer);
    return r.host === location.host ? '' : r.host;
  } catch {
    return '';
  }
}

function watchReading() {
  const article = document.querySelector<HTMLElement>('[data-article]');
  if (!article) return;
  const id = article.dataset.article ?? '';
  const started = performance.now();
  let maxRatio = 0;
  let sent = false;
  const check = () => {
    if (sent) return;
    const r = article.getBoundingClientRect();
    const seen = Math.min(r.height, Math.max(0, innerHeight - r.top));
    maxRatio = Math.max(maxRatio, r.height ? seen / r.height : 0);
    if (maxRatio >= 0.6 && performance.now() - started >= 30_000) {
      sent = true;
      track('read', id, { d: Math.round(maxRatio * 100) });
      removeEventListener('scroll', onScroll);
      clearInterval(timer);
    }
  };
  const onScroll = () => requestAnimationFrame(check);
  addEventListener('scroll', onScroll, { passive: true });
  const timer = setInterval(check, 5000);
}

export function initTrack() {
  document.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest<HTMLElement>('a, button');
    if (!el) return;
    if (el.dataset.track) track(el.dataset.track, el.dataset.trackMeta ?? '');
    else if (el instanceof HTMLAnchorElement && el.href.startsWith('mailto:letsconnect@')) track('cta', 'mailto');
    else if (el.dataset.copy?.includes('@')) track('cta', 'copy-email');
  });

  if (!trackingAllowed()) return;
  track('view', document.title.slice(0, 120), { r: externalReferrer(), u: utm(), n: newSession() ? 1 : 0 });
  watchReading();
}
