(function () {
  'use strict';
  if (document.getElementById('smFlash') || !window.__shopMoreSettings || window.__shopMoreSettings.flash_text_enabled !== true) return;

  var settings = window.__shopMoreSettings;
  var lines = String(settings.flash_text_lines || 'Flash Sale\n30% Off\nToday Only\nShop Now\nshopmore.best')
    .split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 10);
  if (!lines.length) return;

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
    if (!overlay.isConnected || overlay.parentElement !== panel) {
      panel.appendChild(overlay);
      show();
    }
    if (!timer) timer = window.setInterval(show, 3200);
    return true;
  }

  // Keep watching: route rendering and hydration can replace the orange panel.
  var observer = new MutationObserver(function () { mount(); });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  mount();

  window.addEventListener('pagehide', function () {
    if (timer) window.clearInterval(timer);
    timer = null;
    observer.disconnect();
  }, { once: true });
})();
