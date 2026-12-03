/* Replace the static homepage carousel with currently published admin-managed slides. */
(function () {
  'use strict';
  var loaded = false, activeIndex = 0, timer = null;
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]); }); }
  function safeUrl(value) { var url = String(value || '/shop').trim(); return (url.charAt(0) === '/' && url.slice(0,2) !== '//') || /^https:\/\//i.test(url) ? url : '/shop'; }
  function currentHero() { return document.querySelector('#app .hero-slider'); }
  function show(index, root) {
    var slides = Array.from(root.querySelectorAll('.hero-slide'));
    if (!slides.length) return;
    activeIndex = (index + slides.length) % slides.length;
    slides.forEach(function (slide, i) { slide.classList.toggle('active', i === activeIndex); slide.style.display = i === activeIndex ? 'block' : 'none'; slide.setAttribute('aria-hidden', i === activeIndex ? 'false' : 'true'); });
    root.querySelectorAll('.hero-dot').forEach(function (dot, i) { dot.classList.toggle('active', i === activeIndex); dot.setAttribute('aria-pressed', i === activeIndex ? 'true' : 'false'); });
  }
  function bind(root) {
    root.querySelector('.hero-prev')?.addEventListener('click', function () { show(activeIndex - 1, root); restart(root); });
    root.querySelector('.hero-next')?.addEventListener('click', function () { show(activeIndex + 1, root); restart(root); });
    root.querySelectorAll('[data-hero-index]').forEach(function (dot) { dot.addEventListener('click', function () { show(Number(dot.dataset.heroIndex), root); restart(root); }); });
    restart(root);
  }
  function restart(root) { if (timer) clearInterval(timer); timer = setInterval(function () { if (document.visibilityState === 'visible' && root.isConnected) show(activeIndex + 1, root); }, 5500); }
  async function apply() {
    var root = currentHero();
    if (!root || root.dataset.adminHeroManaged === 'true') return;
    try {
      var response = await fetch('/api/hero-banners', { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      var data = await response.json(), banners = Array.isArray(data.banners) ? data.banners : [];
      // An empty manager means no admin banners have been published yet. Keep the legacy carousel visible.
      if (!banners.length) return;
      root.innerHTML = banners.map(function (b, i) {
        var image = b.image_url, mobile = b.mobile_image_url || image;
        return '<article class="hero-slide ' + (i === 0 ? 'active' : '') + '" aria-hidden="' + (i === 0 ? 'false' : 'true') + '"><div class="hero-photo"></div><picture class="hero-managed-picture"><source media="(max-width:700px)" srcset="' + esc(mobile) + '"><img class="hero-managed-image" src="' + esc(image) + '" alt="" loading="' + (i === 0 ? 'eager' : 'lazy') + '" decoding="async"></picture><div class="hero-copy">' + (b.eyebrow ? '<span>' + esc(b.eyebrow) + '</span>' : '') + '<h1>' + esc(b.title) + '</h1>' + (b.description ? '<p>' + esc(b.description) + '</p>' : '') + '<a class="hero-real-cta" href="' + esc(safeUrl(b.button_url)) + '">' + esc(b.button_label || 'Shop now') + ' →</a></div>' + (b.badge_text ? '<div class="hero-badge">' + esc(b.badge_text) + '</div>' : '') + '</article>';
      }).join('') + '<button class="hero-arrow hero-prev" type="button" aria-label="Previous promotion">‹</button><button class="hero-arrow hero-next" type="button" aria-label="Next promotion">›</button><div class="hero-dots" role="tablist" aria-label="Choose homepage promotion">' + banners.map(function (_, i) { return '<button class="hero-dot ' + (i === 0 ? 'active' : '') + '" type="button" data-hero-index="' + i + '" aria-label="Promotion ' + (i + 1) + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '"></button>'; }).join('') + '</div>';
      root.dataset.adminHeroManaged = 'true';
      var style = document.createElement('style');
      style.textContent = '.hero-managed-picture{position:absolute;inset:0;z-index:0;display:block}.hero-managed-image{width:100%;height:100%;object-fit:cover;display:block}.hero-managed-picture:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(10,18,30,.82),rgba(10,18,30,.12));pointer-events:none}.hero-managed-picture~.hero-copy{z-index:2}.hero-managed-picture~.hero-badge{z-index:3}';
      document.head.appendChild(style);
      bind(root);
    } catch (_) { /* Keep the existing built-in carousel as a resilient fallback. */ }
  }
  var observer = new MutationObserver(function () { if (!loaded || !currentHero()) return; var root = currentHero(); if (root && root.dataset.adminHeroManaged !== 'true') apply(); });
  function start() { loaded = true; apply(); var app = document.getElementById('app'); if (app) observer.observe(app, { childList: true, subtree: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once:true }); else start();
})();
