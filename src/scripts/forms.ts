import { $, $$, toast } from './util';
import { visitorId, trackingAllowed, setTracking, track } from './track';

type Turnstile = {
  reset: (el?: Element | string) => void;
  render: (el: Element, opts: Record<string, unknown>) => string;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Explicit rendering so narrow screens get the compact widget (the flexible one needs at least 300 px).
function initTurnstile() {
  const boxes = $$<HTMLElement>('.cf-turnstile');
  if (!boxes.length) return;
  const render = () => {
    const ts = (window as Window & { turnstile?: Turnstile }).turnstile;
    if (!ts) return;
    boxes.forEach((el) => {
      if (el.dataset.rendered) return;
      el.dataset.rendered = '1';
      ts.render(el, { sitekey: el.dataset.sitekey, action: el.dataset.action, theme: 'dark', size: el.clientWidth < 300 ? 'compact' : 'flexible' });
    });
  };
  if ((window as Window & { turnstile?: Turnstile }).turnstile) render();
  else $('script[data-turnstile-api]')?.addEventListener('load', render, { once: true });
}

function setStatus(form: HTMLFormElement, msg: string, error = false) {
  const s = $('.lead-form__status', form);
  if (!s) return;
  s.textContent = msg;
  s.classList.toggle('is-error', error);
}

function initLeadForms() {
  $$<HTMLFormElement>('[data-lead-form]').forEach((form) => {
    const vid = $<HTMLInputElement>('[data-visitor]', form);
    if (vid) vid.value = visitorId();
    let started = false;
    form.addEventListener('focusin', () => {
      if (started) return;
      started = true;
      track('form', (form.elements.namedItem('kind') as HTMLInputElement | null)?.value ?? '');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const email = String(data.get('email') ?? '').trim();
      const nameInput = form.elements.namedItem('name') as HTMLInputElement | null;
      if (nameInput && !nameInput.value.trim()) {
        setStatus(form, 'Please tell us your name.', true);
        nameInput.focus();
        return;
      }
      if (!EMAIL.test(email)) {
        setStatus(form, 'Please enter a valid email address.', true);
        $<HTMLInputElement>('input[name=email]', form)?.focus();
        return;
      }
      const required = $$<HTMLInputElement>('input[type=checkbox][required]', form).find((c) => !c.checked);
      if (required) {
        setStatus(form, 'Please tick the box so we have your permission to email you.', true);
        required.focus();
        return;
      }
      if ($('.cf-turnstile', form) && !data.get('cf-turnstile-response')) {
        setStatus(form, 'Please wait a moment for the security check to finish, then try again.', true);
        return;
      }

      const btn = $<HTMLButtonElement>('button[type=submit]', form);
      if (btn) btn.disabled = true;
      setStatus(form, 'Sending…');
      try {
        const res = await fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
        if (!res.ok || !json.ok) throw new Error(json.message || 'Something went wrong. Please try again.');
        form.classList.add('is-done');
        form.replaceChildren();
        const h = document.createElement('h2');
        h.className = 'lead-form__title';
        h.textContent = 'Please check your inbox';
        const p = document.createElement('p');
        p.className = 'lead-form__text';
        p.textContent = json.message || 'We have sent you a link to confirm your email address.';
        form.append(h, p);
        form.setAttribute('tabindex', '-1');
        form.focus();
      } catch (err) {
        setStatus(form, (err as Error).message, true);
        (window as Window & { turnstile?: Turnstile }).turnstile?.reset($('.cf-turnstile', form) ?? undefined);
        if (btn) btn.disabled = false;
      }
    });
  });
}

const TOKEN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function initConfirmed() {
  const box = $('[data-download-box]');
  const link = $<HTMLAnchorElement>('[data-download-link]');
  const d = new URLSearchParams(location.search).get('d');
  if (!box || !link || !d || !TOKEN.test(d)) return;
  link.href = `/api/download?t=${encodeURIComponent(d)}`;
  box.hidden = false;
}

function initUnsubscribe() {
  const root = $('[data-unsub]');
  if (!root) return;
  const q = new URLSearchParams(location.search);
  const form = $<HTMLFormElement>('[data-unsub-form]', root);
  const t = q.get('t');
  if (q.get('done') === '1') {
    form?.setAttribute('hidden', '');
    $('[data-unsub-done]', root)?.removeAttribute('hidden');
  } else if (t && TOKEN.test(t) && form) {
    (form.elements.namedItem('t') as HTMLInputElement).value = t;
  } else {
    form?.setAttribute('hidden', '');
    $('[data-unsub-missing]', root)?.removeAttribute('hidden');
  }
}

function initShare() {
  $$('[data-share]').forEach((root) => {
    const btn = $<HTMLButtonElement>('[data-share-native]', root);
    if (!btn || typeof navigator.share !== 'function') return;
    btn.closest('li')?.removeAttribute('hidden');
    btn.addEventListener('click', () => {
      const url = root.dataset.url?.replace('utm_source=copy', 'utm_source=native') ?? location.href;
      navigator.share({ title: root.dataset.title, url }).catch(() => {});
    });
  });
}

function initPrivacyToggle() {
  const box = $<HTMLInputElement>('[data-track-toggle]');
  if (!box) return;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  const browserOff = n.globalPrivacyControl === true || navigator.doNotTrack === '1';
  box.checked = trackingAllowed();
  box.disabled = browserOff;
  if (browserOff) $('[data-track-note]')?.removeAttribute('hidden');
  box.addEventListener('change', () => {
    setTracking(box.checked);
    toast(box.checked ? 'Thank you. Anonymous reading insights are on.' : 'Done. We will not record your visits.', undefined, undefined, 3000);
  });
}

export function initForms() {
  initTurnstile();
  initLeadForms();
  initConfirmed();
  initUnsubscribe();
  initShare();
  initPrivacyToggle();
}
