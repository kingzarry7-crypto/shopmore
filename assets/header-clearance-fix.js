/**
 * Fix homepage white band under fixed mobile header.
 * Root cause: clearance script ran before #app was hydrated and never remeasured.
 * This module measures the real header height after render and keeps --shopmore-header-height in sync.
 */
(function () {
  'use strict';
  var frame = 0;
  var observer = null;
  var lastHeight = 0;

  function injectFallbackStyle() {
    if (document.getElementById('shopmore-header-clearance-fallback-fix')) return;
    var style = document.createElement('style');
    style.id = 'shopmore-header-clearance-fallback-fix';
    style.textContent = [
      '@media(max-width:767px){',
      '  #app>#view{padding-top:var(--shopmore-header-height,108px)!important;}',
      '  #app>#view>.hero.hero-banner:first-child{padding-block-start:0!important;margin-block-start:0!important;}',
      '  .hero-banner{padding-top:0!important;}',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function measure() {
    var header = document.querySelector('#app > .lux-header');
    var view = document.getElementById('view');
    if (!header || !view) return false;
    var height = header.getBoundingClientRect().height;
    if (!Number.isFinite(height) || height <= 0) return false;
    var next = Math.ceil(height);
    if (next !== lastHeight) {
      lastHeight = next;
      view.style.setProperty('--shopmore-header-height', next + 'px');
    }
    if (window.ResizeObserver) {
      if (observer) observer.disconnect();
      observer = new ResizeObserver(function () { schedule(); });
      observer.observe(header);
    }
    return true;
  }

  function schedule() {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(function () {
      frame = 0;
      measure();
    });
  }

  function remeasure() {
    schedule();
    setTimeout(schedule, 50);
    setTimeout(schedule, 200);
  }

  window.shopmoreRemeasureHeaderClearance = remeasure;

  injectFallbackStyle();

  // After SPA route renders into #view / shell into #app
  if (window.MutationObserver) {
    var app = document.getElementById('app');
    if (app) {
      new MutationObserver(function () { remeasure(); }).observe(app, {
        childList: true,
        subtree: true
      });
    }
  }

  window.addEventListener('hashchange', remeasure, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', remeasure, { once: true });
  } else {
    remeasure();
  }
})();
