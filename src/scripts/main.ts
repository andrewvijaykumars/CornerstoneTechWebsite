import { $, html, reducedMotion } from './util';
import { initNav, initDock } from './nav';
import { initFx } from './fx';
import { initFaq, initIndustries, initCopy, initFinder } from './ui';
import { initPwa } from './pwa';
import { initTrack } from './track';
import { initForms } from './forms';

// Each feature starts on its own, so one failing (an old browser, a blocked API) can never stop the rest,
// least of all the motion start-up that lifts the intro overlay.
function safely(name: string, fn: () => void) {
  try {
    fn();
  } catch (e) {
    console.warn(`[cornerstone] ${name} failed to start`, e);
  }
}

function boot() {
  safely('nav', initNav);
  safely('dock', initDock);
  safely('fx', initFx);
  safely('faq', initFaq);
  safely('industries', initIndustries);
  safely('finder', initFinder);
  safely('copy', initCopy);
  safely('pwa', initPwa);
  safely('forms', initForms);
  safely('track', initTrack);

  const startGlobe = () => {
    const canvas = $<HTMLCanvasElement>('.hero__canvas');
    if (!canvas) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return;
    const run = () =>
      import('./globe')
        .then((m) => m.startGlobe({ canvas, reducedMotion }))
        .catch(() => null);
    // Keep the main thread free for the intro.
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 400);
  };

  import('./motion')
    .then((m) => m.initMotion(startGlobe))
    .catch(() => {
      html.classList.add('failsafe');
      html.classList.remove('preload');
      startGlobe();
    });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
