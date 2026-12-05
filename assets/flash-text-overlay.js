(function () {
  'use strict';
  if (document.getElementById('smFlash') || !window.__shopMoreSettings || window.__shopMoreSettings.flash_text_enabled !== true) return;

  var settings = window.__shopMoreSettings;
  var lines = String(settings.flash_text_lines || 'Flash Sale\n30% Off\nToday Only\nShop Now\nshopmore.best')
    .split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 10);
  if (!lines.length) return;

  // Keep the promotion within the ShopMore visual system rather than using full-screen neon text.
  var colors = ['#f2d99c', '#f2d99c', '#f2d99c', '#f2d99c'];
  var animations = [
    [{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
    [{ transform: 'translateX(-8px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }]
  ];
  var dailyLimit = Math.max(1, Math.min(10, Number(settings.flash_text_max_per_day) || 1));
  var today = new Date();
  var dayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  var storageKey = 'shopmore_flash_text_daily_' + dayKey;
  function shownToday() {
    try { return Math.max(0, Number(window.localStorage.getItem(storageKey)) || 0); } catch (_) { return 0; }
  }
  if (shownToday() >= dailyLimit) return;
  try { window.localStorage.setItem(storageKey, String(shownToday() + 1)); } catch (_) {}

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var activeIndex = 0;
  var timer = null;
  var overlay = document.createElement('div');
  overlay.id = 'smFlash';
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-atomic', 'true');
  overlay.setAttribute('role', 'status');

  var close = document.createElement('button');
  close.id = 'smFlashClose';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close flash promotion');
  close.textContent = '✕';

  var style = document.createElement('style');
  style.id = 'smFlashStyles';
  style.textContent = '#smFlash{position:fixed;left:12px;right:12px;bottom:calc(var(--nav-h,54px) + env(safe-area-inset-bottom,0px) + 12px);width:min(460px,calc(100vw - 24px));max-height:64px;min-height:48px;margin:0 auto;box-sizing:border-box;z-index:124;display:flex;align-items:center;justify-content:center;padding:9px 52px 9px 15px;border:1px solid rgba(212,175,106,.46);border-radius:15px;background:linear-gradient(135deg,#14251d 0%,#0d1712 100%);color:var(--c,#f2d99c);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:16px;font-weight:900;line-height:1.2;letter-spacing:.055em;text-align:center;text-transform:uppercase;white-space:normal;overflow-wrap:anywhere;box-shadow:0 8px 24px rgba(0,0,0,.22);pointer-events:none;-webkit-text-stroke:0;paint-order:normal;text-shadow:none}#smFlashClose{position:fixed;right:max(20px,calc((100vw - 460px)/2 + 20px));bottom:calc(var(--nav-h,54px) + env(safe-area-inset-bottom,0px) + 22px);z-index:125;width:28px;height:28px;padding:0;border:1px solid rgba(255,255,255,.2);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:14px;line-height:1;cursor:pointer;display:grid;place-items:center;box-shadow:none;pointer-events:auto}#smFlashClose:focus-visible{outline:2px solid #f2d99c;outline-offset:2px}@media(max-width:480px){#smFlash{left:8px;right:8px;width:calc(100vw - 16px);min-height:46px;max-height:62px;padding:8px 48px 8px 12px;border-radius:13px;font-size:14px}#smFlashClose{right:16px;width:26px;height:26px}}@media(prefers-reduced-motion:reduce){#smFlash{-webkit-text-stroke:0;text-shadow:none}}';
  document.head.appendChild(style);
  document.body.appendChild(overlay);
  document.body.appendChild(close);

  function fit(text) {
    var available = Math.max(150, Math.min(420, window.innerWidth - 92));
    return Math.max(12, Math.min(18, available / (String(text).length * .58)));
  }
  function show() {
    if (!overlay.isConnected) return;
    var message = lines[activeIndex % lines.length].toUpperCase();
    overlay.style.setProperty('--c', colors[activeIndex % colors.length]);
    overlay.textContent = message;
    overlay.style.fontSize = fit(message) + 'px';
    if (!reduceMotion && typeof overlay.animate === 'function') {
      overlay.animate(animations[activeIndex % animations.length], { duration: 360, easing: 'ease-out' });
    }
    activeIndex += 1;
  }
  function closeOverlay() {
    if (!overlay.isConnected) return;
    if (timer) window.clearInterval(timer);
    timer = null;
    overlay.remove();
    close.remove();
    style.remove();
  }

  close.addEventListener('click', closeOverlay);
  window.addEventListener('resize', function () {
    if (overlay.isConnected) overlay.style.fontSize = fit(overlay.textContent) + 'px';
  }, { passive: true });
  show();
  timer = window.setInterval(show, 3200);
})();