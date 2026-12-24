/** Install button and update icon for the hub page. Does nothing when opened from file://. */
(async () => {
  'use strict';

  const CHECK_EVERY = 60 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  /* ---------- Install ---------- */

  const install = $('install');
  let prompt = null;

  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; install.hidden = false; });
  addEventListener('appinstalled', () => { prompt = null; install.hidden = true; });

  // iOS has no install prompt, so show the steps. iPadOS reports itself as a Mac with touch.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !standalone && location.protocol !== 'file:') install.hidden = false;

  install.addEventListener('click', async () => {
    if (!prompt) { $('iosInstall').showModal(); return; }
    const p = prompt;
    prompt = null; install.hidden = true;   // each prompt event works once; the browser sends another if declined
    await p.prompt();
  });

  /* ---------- Updates ---------- */

  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;

  const button = $('update');
  let reg, updating = false;

  /** A waiting worker with no controller is the first install, not an update. */
  const refresh = () => { button.hidden = !updating && !(reg?.waiting && navigator.serviceWorker.controller); };

  const watch = (worker) => worker?.addEventListener('statechange', refresh);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) location.reload();
    else refresh();
  });

  button.addEventListener('click', () => {
    if (updating || !reg.waiting) return;
    updating = true;
    button.classList.add('busy');
    reg.waiting.postMessage('activate-update');
  });

  try {
    reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch (err) {
    console.warn('Offline mode is unavailable:', err);
    return;
  }
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
  refresh();

  // An installed app can stay open for days without a page load, so look for updates ourselves.
  const check = () => { if (navigator.onLine && document.visibilityState === 'visible') reg.update().catch(() => {}); };
  document.addEventListener('visibilitychange', check);
  addEventListener('online', check);
  setInterval(check, CHECK_EVERY);
})();
