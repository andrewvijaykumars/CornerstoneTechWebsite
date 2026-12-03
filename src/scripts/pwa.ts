import { $ } from './util';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export function initPwa() {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  if ('serviceWorker' in navigator && secure) {
    addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        // Updates apply silently (the worker skips waiting); never interrupt reading with a prompt or a reload.
        reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        /* registration is a progressive enhancement */
      }
    });
  }

  let deferred: InstallEvent | null = null;
  const btn = $<HTMLButtonElement>('[data-install]');
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    if (btn) btn.hidden = false;
  });
  btn?.addEventListener('click', async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.hidden = true;
  });
  addEventListener('appinstalled', () => {
    if (btn) btn.hidden = true;
  });
}
