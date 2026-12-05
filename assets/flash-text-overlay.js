(function () {
  'use strict';
  if (document.getElementById('smFlash') || !window.__shopMoreSettings || window.__shopMoreSettings.flash_text_enabled !== true) return;

  var settings = window.__shopMoreSettings;
  var lines = String(settings.flash_text_lines || 'Flash Sale\n30% Off\nToday Only\nShop Now\nshopmore.best')
    .split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 10);
  if (!lines.length) return;

  var dailyLimit = Math.max(1, Math.min(10, Number(settings.flash_text_max_per_day) || 1));
  var today = new Date();
  var dayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  var storageKey = 'shopmore_flash_text_daily_' + dayKey;
  function shownToday() {
    try { return Math.max(0, Number(window.localStorage.getItem(storageKey)) || 0); } catch (_) { return 0; }
  }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var activeIndex = 0;
  var timer = null;
  var overlay = document.createElement('span');
  overlay.id = 'smFlash';
  overlay.className = 'shopmore-flash-rotating-text';
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-atomic', 'true');
  overlay.setAttribute('role', 'status');

  function show() {
    if (!overlay.isConnected) return;
    var message = lines[activeIndex % lines.length].toUpperCase();
    overlay.textContent = message;
    if (!reduceMotion && typeof overlay.animate === 'function') {
      overlay.animate(
        [{ transform: 'translateY(5px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
        { duration: 320, easing: 'ease-out' }
      );
    }
    activeIndex += 1;
  }

  function mount() {
    var panel = document.querySelector('.shopmore-flash-featured');
    if (!panel) return false;
    if (shownToday() >= dailyLimit) {
      observer.disconnect();
      return true;
    }
    if (!overlay.isConnected || overlay.parentElement !== panel) {
      panel.appendChild(overlay);
      try { window.localStorage.setItem(storageKey, String(shownToday() + 1)); } catch (_) {}
    }
    if (!timer) {
      show();
      timer = window.setInterval(show, 3200);
    }
    observer.disconnect();
    return true;
  }

  var observer = new MutationObserver(function () {
    if (mount()) return;
  });
  if (!mount()) observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('pagehide', function () {
    if (timer) window.clearInterval(timer);
    timer = null;
    observer.disconnect();
  }, { once: true });
})();
