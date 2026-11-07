(function () {
  'use strict';
  const SETTINGS_URL = '/api/store-settings';
  const STORAGE_KEY = 'shopmore-promo-popup-dismissed-until-v2';
  const SESSION_KEY = 'shopmore-promo-popup-seen-this-session';

  function safeDestination(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
    try {
      const url = new URL(raw, window.location.origin);
      return url.protocol === 'https:' ? url.href : '';
    } catch (_) { return ''; }
  }

  function wasRecentlySeen(days) {
    try {
      if (days <= 0) return sessionStorage.getItem(SESSION_KEY) === '1';
      const until = Number(localStorage.getItem(STORAGE_KEY) || 0);
      return Number.isFinite(until) && until > Date.now();
    } catch (_) { return false; }
  }

  function rememberSeen(days) {
    try {
      if (days <= 0) sessionStorage.setItem(SESSION_KEY, '1');
      else localStorage.setItem(STORAGE_KEY, String(Date.now() + days * 86400000));
    } catch (_) {}
  }

  function inSchedule(settings) {
    const now = Date.now();
    const start = settings.popup_starts_at ? Date.parse(settings.popup_starts_at) : NaN;
    const end = settings.popup_ends_at ? Date.parse(settings.popup_ends_at) : NaN;
    if (Number.isFinite(start) && now < start) return false;
    if (Number.isFinite(end) && now >= end) return false;
    return true;
  }

  function createPopup(settings, repeatDays) {
    const overlay = document.createElement('div');
    overlay.className = 'sm-promo-overlay';
    // Keep the promotion fixed above the storefront even if theme CSS is overridden.
    overlay.style.setProperty('position', 'fixed', 'important');
    overlay.style.setProperty('inset', '0', 'important');
    overlay.style.setProperty('z-index', '2147483647', 'important');
    overlay.style.setProperty('display', 'grid', 'important');
    overlay.style.setProperty('place-items', 'center', 'important');
    overlay.style.setProperty('width', '100vw', 'important');
    overlay.style.setProperty('height', '100dvh', 'important');
    overlay.style.setProperty('padding', '16px', 'important');
    overlay.style.setProperty('background', 'rgba(0,0,0,.76)', 'important');
    overlay.style.setProperty('backdrop-filter', 'blur(7px)', 'important');
    overlay.innerHTML =
      '<section class="sm-promo-dialog" role="dialog" aria-modal="true" aria-labelledby="sm-promo-title" aria-describedby="sm-promo-description">' +
        '<button class="sm-promo-close" type="button" aria-label="Close advertisement">×</button>' +
        '<div class="sm-promo-image-wrap"><img class="sm-promo-image" alt=""></div>' +
        '<div class="sm-promo-copy">' +
          '<p class="sm-promo-eyebrow"></p>' +
          '<h2 class="sm-promo-title" id="sm-promo-title"></h2>' +
          '<p class="sm-promo-description" id="sm-promo-description"></p>' +
          '<a class="sm-promo-cta"></a>' +
          '<button class="sm-promo-dismiss" type="button">Maybe later</button>' +
        '</div>' +
      '</section>';

    const dialog = overlay.querySelector('.sm-promo-dialog');
    dialog.style.setProperty('position', 'relative', 'important');
    dialog.style.setProperty('width', 'min(680px, 100%)', 'important');
    dialog.style.setProperty('max-height', '90dvh', 'important');
    dialog.style.setProperty('overflow', 'auto', 'important');
    dialog.style.setProperty('margin', 'auto', 'important');

    const imageUrl = safeDestination(settings.popup_image_url);
    const image = overlay.querySelector('.sm-promo-image');
    const imageWrap = overlay.querySelector('.sm-promo-image-wrap');
    if (imageUrl) {
      image.src = imageUrl;
      image.alt = String(settings.popup_title || 'ShopMore promotion');
      image.addEventListener('error', function () { imageWrap.hidden = true; });
    } else imageWrap.hidden = true;

    overlay.querySelector('.sm-promo-eyebrow').textContent = settings.popup_eyebrow || 'SHOPMORE EXCLUSIVE';
    overlay.querySelector('.sm-promo-title').textContent = settings.popup_title || 'Discover Something Special';
    overlay.querySelector('.sm-promo-description').textContent = settings.popup_description || '';
    const cta = overlay.querySelector('.sm-promo-cta');
    const destination = safeDestination(settings.popup_button_url || '/#products');
    cta.textContent = settings.popup_button_label || 'Explore ShopMore';
    cta.href = destination || '/#products';
    if (!destination) cta.hidden = true;

    function close() {
      overlay.classList.remove('is-open');
      rememberSeen(repeatDays);
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKeydown);
      window.setTimeout(function () { overlay.remove(); }, 320);
    }
    function onKeydown(event) {
      if (event.key === 'Escape') close();
    }
    overlay.querySelector('.sm-promo-close').addEventListener('click', close);
    overlay.querySelector('.sm-promo-dismiss').addEventListener('click', close);
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) close();
    });
    cta.addEventListener('click', close);
    document.addEventListener('keydown', onKeydown);
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    const closeButton = overlay.querySelector('.sm-promo-close');
    window.setTimeout(function () { closeButton.focus({ preventScroll: true }); }, 60);
  }

  async function init() {
    try {
      const response = await fetch(SETTINGS_URL, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      const settings = payload && payload.settings;
      if (!settings || settings.popup_enabled !== true || !inSchedule(settings)) return;
      const repeatDays = Math.max(0, Math.min(30, Number(settings.popup_repeat_days) || 0));
      if (wasRecentlySeen(repeatDays)) return;
      const delay = Math.max(0, Math.min(60, Number(settings.popup_delay_seconds) || 0));
      window.setTimeout(function () {
        if (document.visibilityState !== 'visible') return;
        createPopup(settings, repeatDays);
      }, delay * 1000);
    } catch (_) {
      // The storefront remains usable if promotion settings are unavailable.
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();