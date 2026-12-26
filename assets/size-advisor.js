(function () {
  'use strict';
  if (window.__shopmoreSizeAdvisorLoaded) return;
  window.__shopmoreSizeAdvisorLoaded = true;
  var activeProduct = '';
  var profileKey = 'shopmore-size-profile-v1';
  var profile = {};
  try { profile = JSON.parse(localStorage.getItem(profileKey) || '{}') || {}; } catch (_) {}

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
    });
  }
  function findSizeControl(buybox) {
    var named = Array.from(buybox.querySelectorAll('.shopmore-variant-picker [data-variant-attribute-name]'));
    var match = named.find(function (node) {
      return /size/i.test(node.getAttribute('data-variant-attribute-name') || '');
    });
    if (match) return match;
    var options = Array.from(buybox.querySelectorAll('[data-opt-select]'));
    return options.find(function (node) {
      return /size/i.test(node.getAttribute('data-opt-select') || '');
    }) || null;
  }
  function ensureGuideLink() {
    var buybox = document.querySelector('#app .shopmore-product-buybox');
    if (!buybox) return;
    var sizeControl = findSizeControl(buybox);
    if (!sizeControl) return;
    if (buybox.querySelector('[data-shopmore-size-guide]')) return;
    var anchor = sizeControl.closest('.shopmore-variant-group') || sizeControl.closest('.field') || sizeControl.parentElement;
    if (!anchor) return;
    var link = document.createElement('button');
    link.type = 'button';
    link.className = 'shopmore-size-guide-link';
    link.setAttribute('data-shopmore-size-guide', '');
    link.textContent = 'Size Guide';
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', function () {
      var product = buybox.querySelector('[data-detail-add]');
      activeProduct = product ? product.getAttribute('data-detail-add') : '';
      openAdvisor();
    });
    anchor.insertAdjacentElement('afterend', link);
  }
  function currentProfile() {
    return {
      height: Number(profile.height) || 177,
      weight: Number(profile.weight) || 63,
      bust: Number(profile.bust) || 92,
      waist: Number(profile.waist) || 74,
      hips: Number(profile.hips) || 100,
      unit: profile.unit || 'cm',
      weightUnit: profile.weightUnit || 'kg'
    };
  }
  function chartForProduct() {
    var buybox = document.querySelector('#app .shopmore-product-buybox');
    if (buybox) {
      var raw = buybox.getAttribute('data-shopmore-size-chart');
      if (raw) { try { return JSON.parse(raw); } catch (_) {} }
    }
    var node = document.querySelector('[data-shopmore-size-chart="' + activeProduct.replace(/[^a-zA-Z0-9_-]/g, '') + '"]');
    if (node) { try { return JSON.parse(node.textContent); } catch (_) {} }
    var charts = window.shopmoreProductSizeCharts;
    return charts && charts[activeProduct] ? charts[activeProduct] : null;
  }
  function recommendation(p, chart) {
    if (!chart || !Array.isArray(chart.sizes) || !chart.sizes.length) return '';
    var measures = ['bust', 'waist', 'hips'];
    var matches = chart.sizes.map(function (row) {
      var score = 0, count = 0;
      measures.forEach(function (key) {
        var value = Number(p[key]), range = row[key];
        if (chart.unit === 'in' && Number.isFinite(value)) value = value / 2.54;
        if (range && Number.isFinite(value)) {
          var min = Array.isArray(range) ? Number(range[0]) : Number(range.min);
          var max = Array.isArray(range) ? Number(range[1]) : Number(range.max);
          if (Number.isFinite(min) && Number.isFinite(max)) {
            score += value < min ? min - value : value > max ? value - max : 0;
            count++;
          }
        }
      });
      return { label: row.label || row.size, score: count ? score : Infinity };
    }).filter(function (row) { return row.label && Number.isFinite(row.score); });
    matches.sort(function (a, b) { return a.score - b.score; });
    return matches.length ? matches[0].label : '';
  }
  function recommendationReason(p, chart, label) {
    if (!label || !chart || !Array.isArray(chart.sizes)) return '';
    var row = chart.sizes.find(function (item) { return String(item.label || item.size || '') === String(label); });
    if (!row) return '';
    var checks = ['bust', 'waist', 'hips'].map(function (key) {
      var value = Number(p[key]);
      if (chart.unit === 'in' && Number.isFinite(value)) value = value / 2.54;
      var range = row[key];
      if (!range || !Number.isFinite(value)) return null;
      var min = Array.isArray(range) ? Number(range[0]) : Number(range.min);
      var max = Array.isArray(range) ? Number(range[1]) : Number(range.max);
      if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
      return { key: key, inside: value >= min && value <= max, value: value, min: min, max: max };
    }).filter(Boolean);
    if (!checks.length) return 'This is the closest match in the seller’s chart. Check the measurements below before ordering.';
    var outside = checks.filter(function (item) { return !item.inside; });
    if (!outside.length) return 'Your bust, waist and hip measurements all fall within this size’s seller-provided ranges.';
    var names = outside.map(function (item) { return item.key === 'hips' ? 'hips' : item.key; });
    return 'Closest match: ' + names.join(' and ') + ' fall outside this size’s listed range. Compare the chart carefully before ordering.';
  }
  function avatar(p) {
    var heightScale = Math.max(.78, Math.min(1.18, p.height / 177));
    var bust = Math.max(.82, Math.min(1.22, p.bust / 92));
    var waist = Math.max(.82, Math.min(1.25, p.waist / 74));
    var hips = Math.max(.82, Math.min(1.25, p.hips / 100));
    return '<svg class="sm-size-avatar" viewBox="0 0 150 260" role="img" aria-label="Illustration adjusts with your body measurements">' +
      '<path d="M22 18V239" class="sm-ruler"/>' +
      Array.from({length:15}, function (_, i) { return '<path d="M22 ' + (20+i*15) + 'h' + (i%2===0?12:6) + '" class="sm-ruler-tick"/>'; }).join('') +
      '<path d="M35 35H137" class="sm-height-line"/><circle cx="35" cy="35" r="3" class="sm-height-dot"/>' +
      '<g transform="translate(0 128) scale(1 ' + heightScale.toFixed(3) + ') translate(0 -128)">' +
      '<circle cx="83" cy="48" r="12" class="sm-body-fill"/>' +
      '<path d="M74 62 C' + (83-25*bust).toFixed(1) + ' 63 ' + (83-25*bust).toFixed(1) + ' 82 ' + (83-22*bust).toFixed(1) + ' 104 L' + (83-17*waist).toFixed(1) + ' 132 L' + (83-29*hips).toFixed(1) + ' 151 L' + (83-25*hips).toFixed(1) + ' 163 L77 163 L80 235 L86 235 L83 164 L86 235 L92 235 L' + (83+25*hips).toFixed(1) + ' 163 L' + (83+29*hips).toFixed(1) + ' 151 L' + (83+17*waist).toFixed(1) + ' 132 L' + (83+22*bust).toFixed(1) + ' 104 C' + (83+25*bust).toFixed(1) + ' 82 ' + (83+25*bust).toFixed(1) + ' 63 92 62Z" class="sm-body-fill"/>' +
      '<path d="M' + (83-22*bust).toFixed(1) + ' 76 Q' + (83-35*bust).toFixed(1) + ' 82 ' + (83-35*bust).toFixed(1) + ' 111 L' + (83-36*bust).toFixed(1) + ' 143 M' + (83+22*bust).toFixed(1) + ' 76 Q' + (83+35*bust).toFixed(1) + ' 82 ' + (83+35*bust).toFixed(1) + ' 111 L' + (83+36*bust).toFixed(1) + ' 143" class="sm-body-line"/>' +
      '</g></svg>';
  }
  function modalMarkup() {
    var p = currentProfile(), chart = chartForProduct(), estimate = recommendation(p, chart);
    var productTitle = document.querySelector('#app .shopmore-product-title, #app .detail-buybox h1');
    var productImage = document.querySelector('#app #main-product-img');
    var titleText = productTitle ? productTitle.textContent.trim() : 'Selected product';
    var imageMarkup = productImage && productImage.getAttribute('src')
      ? '<img src="' + esc(productImage.getAttribute('src')) + '" alt="" loading="lazy">'
      : '♧';
    var chartRows = chart && Array.isArray(chart.sizes) ? chart.sizes : [];
    return '<div class="sm-size-backdrop" data-size-close>' +
      '<section class="sm-size-dialog" role="dialog" aria-modal="true" aria-labelledby="sm-size-title">' +
      '<header class="sm-size-header"><h2 id="sm-size-title">Size Advisor</h2><button type="button" data-size-close aria-label="Close size advisor">×</button></header>' +
      '<nav class="sm-size-tabs"><button type="button" data-size-tab="find" class="' + (profile.tab !== 'chart' ? 'active' : '') + '">Find My Size</button><button type="button" data-size-tab="chart" class="' + (profile.tab === 'chart' ? 'active' : '') + '">Size Chart</button></nav>' +
      '<div class="sm-size-product"><span class="sm-size-product-thumb">' + imageMarkup + '</span><div><strong>' + esc(titleText) + '</strong><small>Size guide for this item</small></div></div>' +
      '<div class="sm-size-content" data-size-content>' + (profile.tab === 'chart' ? chartMarkup(chartRows) : findMarkup(p, estimate)) + '</div>' +
      '</section></div>';
  }
  function findMarkup(p, estimate) {
    return '<div class="sm-size-progress"><i></i><i></i><i></i></div><small class="sm-size-step">01 / 03</small>' +
      '<h3>Let’s find your fit</h3><p class="sm-size-intro">Adjust your measurements to get a size recommendation.</p>' +
      '<div class="sm-size-measure-layout"><div class="sm-size-avatar-wrap">' + avatar(p) + '</div><div class="sm-size-controls">' +
      control('HEIGHT', 'height', p.height, 140, 210, p.unit === 'cm' ? 'cm' : 'cm') +
      '<div class="sm-size-unit-row"><button data-unit="cm" class="' + (p.unit === 'cm' ? 'active' : '') + '">CM</button><button data-unit="ft" class="' + (p.unit === 'ft' ? 'active' : '') + '">FT/IN</button></div>' +
      control('WEIGHT', 'weight', p.weight, 40, 140, p.weightUnit) +
      '<div class="sm-size-unit-row"><button data-weight-unit="kg" class="' + (p.weightUnit === 'kg' ? 'active' : '') + '">KG</button><button data-weight-unit="lbs" class="' + (p.weightUnit === 'lbs' ? 'active' : '') + '">LBS</button></div></div></div>' +
      '<div class="sm-size-extra"><h4>Refine your fit</h4>' + control('BUST', 'bust', p.bust, 65, 130, 'cm') + control('WAIST', 'waist', p.waist, 50, 120, 'cm') + control('HIPS', 'hips', p.hips, 70, 145, 'cm') + '</div>' +
      '<div class="sm-size-estimate"><div><strong>LIVE ESTIMATE</strong><small>' + (estimate ? 'Based on this seller’s product size chart' : 'Seller size chart needed for a reliable recommendation') + '</small></div><b>' + (estimate ? esc(estimate) : '—') + '</b></div>' + (estimate ? '<p class="sm-size-reason" aria-live="polite">' + esc(recommendationReason(p, chart, estimate)) + '</p>' : '') +
      '<p class="sm-size-privacy">♙ Saved privately on this device, so every piece shows your size.</p>' +
      '<button type="button" class="sm-size-continue" data-size-tab="chart">CONTINUE →</button>';
  }
  function control(label, key, value, min, max, unit) {
    return '<label class="sm-size-control"><span>' + label + '</span><strong data-size-value="' + key + '">' + value + ' <small>' + unit + '</small></strong><input type="range" data-size-measure="' + key + '" min="' + min + '" max="' + max + '" value="' + value + '"></label>';
  }
  function chartMarkup(rows) {
    if (!rows.length) return '<h3>Size chart</h3><p class="sm-size-intro">The seller has not added a measurement chart for this product yet. Please contact the seller before choosing a size. We won’t guess your fit.</p>';
    var unit = chartForProduct() && chartForProduct().unit || 'cm'; return '<h3>Product size chart</h3><div class="sm-size-table-wrap"><table><thead><tr><th>Size</th><th>Bust (' + esc(unit) + ')</th><th>Waist (' + esc(unit) + ')</th><th>Hips (' + esc(unit) + ')</th></tr></thead><tbody>' +
      rows.map(function (row) { return '<tr><td>' + esc(row.label || row.size || '') + '</td><td>' + rangeText(row.bust) + '</td><td>' + rangeText(row.waist) + '</td><td>' + rangeText(row.hips) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  function rangeText(value) {
    if (Array.isArray(value)) return esc(value[0]) + '–' + esc(value[1]);
    if (value && typeof value === 'object') return esc(value.min) + '–' + esc(value.max);
    return '—';
  }
  function openAdvisor() {
    closeAdvisor();
    var root = document.createElement('div');
    root.id = 'shopmore-size-advisor-root';
    root.innerHTML = modalMarkup();
    document.body.appendChild(root);
    document.body.classList.add('sm-size-open');
    root.addEventListener('click', onModalClick);
    root.addEventListener('input', onModalInput);
    document.addEventListener('keydown', onKeyDown);
  }
  function closeAdvisor() {
    var root = document.getElementById('shopmore-size-advisor-root');
    if (root) root.remove();
    document.body.classList.remove('sm-size-open');
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(event) { if (event.key === 'Escape') closeAdvisor(); }
  function onModalClick(event) {
    var close = event.target.closest('[data-size-close]');
    if (close) { closeAdvisor(); return; }
    var tab = event.target.closest('[data-size-tab]');
    if (tab) {
      profile.tab = tab.getAttribute('data-size-tab');
      persist();
      var content = document.querySelector('#shopmore-size-advisor-root [data-size-content]');
      if (content) content.innerHTML = profile.tab === 'chart' ? chartMarkup((chartForProduct() || {}).sizes || []) : findMarkup(currentProfile(), recommendation(currentProfile(), chartForProduct()));
      document.querySelectorAll('#shopmore-size-advisor-root [data-size-tab]').forEach(function (button) {
        button.classList.toggle('active', button.getAttribute('data-size-tab') === profile.tab);
      });
    }
    var unit = event.target.closest('[data-unit]');
    if (unit) { profile.unit = unit.getAttribute('data-unit'); persist(); refresh(); }
    var weightUnit = event.target.closest('[data-weight-unit]');
    if (weightUnit) { profile.weightUnit = weightUnit.getAttribute('data-weight-unit'); persist(); refresh(); }
  }
  function onModalInput(event) {
    var input = event.target.closest('[data-size-measure]');
    if (!input) return;
    profile[input.getAttribute('data-size-measure')] = Number(input.value);
    persist();
    refresh();
  }
  function persist() {
    try { localStorage.setItem(profileKey, JSON.stringify(profile)); } catch (_) {}
  }
  function refresh() {
    var root = document.querySelector('#shopmore-size-advisor-root');
    if (!root) return;
    var tab = profile.tab || 'find';
    var content = root.querySelector('[data-size-content]');
    if (tab === 'find' && content) content.innerHTML = findMarkup(currentProfile(), recommendation(currentProfile(), chartForProduct()));
    root.querySelectorAll('[data-size-tab]').forEach(function (button) { button.classList.toggle('active', button.getAttribute('data-size-tab') === tab); });
  }
  function watch() {
    ensureGuideLink();
    var app = document.getElementById('app');
    if (app && !app.__sizeAdvisorObserver) {
      var observer = new MutationObserver(ensureGuideLink);
      observer.observe(app, { childList: true, subtree: true });
      app.__sizeAdvisorObserver = observer;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
  window.addEventListener('hashchange', watch);
  window.addEventListener('popstate', watch);
})();