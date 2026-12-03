import { $, $$, toast } from './util';

export function initCopy() {
  $$<HTMLButtonElement>('[data-copy]').forEach((btn) => {
    const label = $('span', btn);
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy ?? '';
      try {
        await navigator.clipboard.writeText(text);
        if (label) label.textContent = 'Copied';
        toast(btn.dataset.copyLabel ?? (text.includes('@') ? 'Email address copied' : 'Copied'), undefined, undefined, 2500);
        setTimeout(() => label && (label.textContent = 'Copy address'), 2200);
      } catch {
        toast(`Select and copy: ${text}`, undefined, undefined, 5000);
      }
    });
  });
}

export function initFaq() {
  const items = $$('[data-faq]');
  items.forEach((item) => {
    const btn = $<HTMLButtonElement>('.faq__q', item);
    btn?.addEventListener('click', () => {
      const open = !item.classList.contains('is-open');
      items.forEach((o) => {
        const isThis = o === item;
        const should = isThis ? open : false;
        o.classList.toggle('is-open', should);
        $('.faq__q', o)?.setAttribute('aria-expanded', String(should));
      });
    });
  });
}

export function initFinder() {
  const root = $('[data-finder]');
  if (!root) return;
  const tabs = $$<HTMLButtonElement>('[role=tab]', root);
  const panels = $$<HTMLElement>('[role=tabpanel]', root);
  const select = (i: number, focus = false) => {
    tabs.forEach((t, n) => {
      t.setAttribute('aria-selected', String(n === i));
      t.tabIndex = n === i ? 0 : -1;
    });
    panels.forEach((p, n) => p.toggleAttribute('data-active', n === i));
    if (focus) {
      tabs[i]?.focus();
      tabs[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', (e) => {
      const n = tabs.length;
      const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      select((next + n) % n, true);
    });
  });
}

export function initIndustries() {
  const root = $('[data-ind]');
  if (!root) return;
  const tabs = $$<HTMLButtonElement>('[role=tab]', root);
  const panel = $('[role=tabpanel]', root);
  const title = $('[data-ind-title]', root);
  const desc = $('[data-ind-desc]', root);
  const link = $<HTMLAnchorElement>('[data-ind-link]', root);
  const num = $('.ind__num', root);
  if (!panel || !title || !desc || !link || !num) return;

  const select = (i: number, focus = false) => {
    const tab = tabs[i];
    if (!tab) return;
    tabs.forEach((t, n) => {
      t.setAttribute('aria-selected', String(n === i));
      t.tabIndex = n === i ? 0 : -1;
    });
    title.textContent = tab.dataset.title ?? '';
    desc.textContent = tab.dataset.desc ?? '';
    link.href = tab.dataset.href ?? '#';
    num.textContent = String(i + 1).padStart(2, '0');
    panel.setAttribute('aria-labelledby', tab.id);
    if (focus) tab.focus();
    root.dispatchEvent(new CustomEvent('ind-change', { bubbles: true }));
  };

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', (e) => {
      const n = tabs.length;
      const key = e.key;
      let next = -1;
      if (key === 'ArrowDown' || key === 'ArrowRight') next = (i + 1) % n;
      else if (key === 'ArrowUp' || key === 'ArrowLeft') next = (i - 1 + n) % n;
      else if (key === 'Home') next = 0;
      else if (key === 'End') next = n - 1;
      if (next >= 0) {
        e.preventDefault();
        select(next, true);
        tabs[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  });
}
