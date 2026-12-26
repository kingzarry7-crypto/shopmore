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
    if (buybox.querySelector('[data-shopmore-size-guide]')) return;
    // A seller may provide a chart even when the product has no selectable
    // size option. In that case the guide still needs a visible entry point.
    var chart = chartForProduct();
    var hasChart = !!(chart && Array.isArray(chart.sizes) && chart.sizes.length);
    if (!sizeControl && !hasChart) return;
    var anchor = sizeControl
      ? (sizeControl.closest('.shopmore-variant-group') || sizeControl.closest('.field') || sizeControl.parentElement)
      : (buybox.querySelector('.shopmore-product-title, h1') || buybox);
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
  function heightSliderValue(p) { return p.unit === 'ft' ? Math.round(p.height / 2.54) : Math.round(p.height); }
  function weightSliderValue(p) { return p.weightUnit === 'lbs' ? Math.round(p.weight * 2.2046226218) : Math.round(p.weight); }
  function heightLabel(p) {
    if (p.unit !== 'ft') return Math.round(p.height) + ' <small>cm</small>';
    var inches = Math.round(p.height / 2.54);
    return Math.floor(inches / 12) + ' ft ' + (inches % 12) + ' in';
  }
  function weightLabel(p) {
    return p.weightUnit === 'lbs'
      ? Math.round(p.weight * 2.2046226218) + ' <small>lbs</small>'
      : Math.round(p.weight) + ' <small>kg</small>';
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
    var heightScale = Math.max(.9, Math.min(1.1, p.height / 177));
    return '<svg class="sm-size-avatar" viewBox="0 0 150 260" role="img" aria-label="Straight front-facing body measurement guide">' +
      '<path d="M22 18V239" class="sm-ruler"/>' +
      Array.from({length:15}, function (_, i) { return '<path d="M22 ' + (20+i*15) + 'h' + (i%2===0?12:6) + '" class="sm-ruler-tick"/>'; }).join('') +
      '<path d="M35 35H137" class="sm-height-line"/><circle cx="35" cy="35" r="3" class="sm-height-dot"/>' +
      '<g transform="translate(0 128) scale(1 ' + heightScale.toFixed(3) + ') translate(0 -128)">' +
      '<circle cx="83" cy="48" r="12" class="sm-body-fill"/>' +
      '<path d="M78 61 L78 68 L88 68 L88 61 M72 69 L94 69 L102 74 L106 94 L99 124 L99 145 L67 145 L67 124 L60 94 L64 74 Z" class="sm-body-fill"/>' +
      '<path d="M64 74 Q55 78 54 94 L51 142 M102 74 Q111 78 112 94 L115 142" class="sm-body-line"/>' +
      '<path d="M83 145 L83 235 M67 145 L70 235 L77 235 L80 145 M86 145 L86 235 L93 235 L99 145" class="sm-body-line"/>' +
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
      '<div class="sm-size-content" data-size-content>' + (profile.tab === 'chart' ? chartMarkup(chartRows) : findMarkup(p, estimate, chart)) + '</div>' +
      '</section></div>';
  }
  function findMarkup(p, estimate, chart) {
    return '<div class="sm-size-progress"><i></i><i></i><i></i></div><small class="sm-size-step">01 / 03</small>' +
      '<h3>Let’s find your fit</h3><p class="sm-size-intro">Adjust your measurements to get a size recommendation.</p>' +
      '<div class="sm-size-measure-layout"><div class="sm-size-avatar-wrap">' + avatar(p) + '</div><div class="sm-size-controls">' +
      control('HEIGHT', 'height', heightSliderValue(p), p.unit === 'ft' ? 55 : 140, p.unit === 'ft' ? 83 : 210, p.unit === 'ft' ? 'ft/in' : 'cm', heightLabel(p)) +
      '<div class="sm-size-unit-row"><button data-unit="cm" class="' + (p.unit === 'cm' ? 'active' : '') + '">CM</button><button data-unit="ft" class="' + (p.unit === 'ft' ? 'active' : '') + '">FT/IN</button></div>' +
      control('WEIGHT', 'weight', weightSliderValue(p), p.weightUnit === 'lbs' ? 88 : 40, p.weightUnit === 'lbs' ? 309 : 140, p.weightUnit, weightLabel(p)) +
      '<div class="sm-size-unit-row"><button data-weight-unit="kg" class="' + (p.weightUnit === 'kg' ? 'active' : '') + '">KG</button><button data-weight-unit="lbs" class="' + (p.weightUnit === 'lbs' ? 'active' : '') + '">LBS</button></div></div></div>' +
      '<div class="sm-size-extra"><h4>Refine your fit</h4>' + control('BUST', 'bust', p.bust, 65, 130, 'cm') + control('WAIST', 'waist', p.waist, 50, 120, 'cm') + control('HIPS', 'hips', p.hips, 70, 145, 'cm') + '</div>' +
      '<div class="sm-size-estimate"><div><strong>LIVE ESTIMATE</strong><small>' + (estimate ? 'Based on this seller’s product size chart' : 'Seller size chart needed for a reliable recommendation') + '</small></div><b>' + (estimate ? esc(estimate) : '—') + '</b></div>' + (estimate ? '<p class="sm-size-reason" aria-live="polite">' + esc(recommendationReason(p, chart, estimate)) + '</p>' : '') +
      '<p class="sm-size-privacy">♙ Saved privately on this device, so every piece shows your size.</p>' +
      '<button type="button" class="sm-size-continue" data-size-tab="chart">CONTINUE →</button>';
  }
  function control(label, key, value, min, max, unit, display) {
    return '<label class="sm-size-control"><span>' + label + '</span><strong data-size-value="' + key + '">' + (display || (value + ' <small>' + unit + '</small>')) + '</strong><input type="range" data-size-measure="' + key + '" min="' + min + '" max="' + max + '" value="' + value + '"></label>';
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
    root.addEventListener('click', onModalClick, true);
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
    // Keep Size Advisor interactions inside the dialog; storefront delegated
    // click handlers must not interpret tab taps as product-page navigation.
    event.preventDefault();
    event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    var close = event.target.closest('[data-size-close]');
    if (close) { closeAdvisor(); return; }
    var tab = event.target.closest('[data-size-tab]');
    if (tab) {
      profile.tab = tab.getAttribute('data-size-tab');
      persist();
      var root = document.getElementById('shopmore-size-advisor-root');
      var content = root && root.querySelector('[data-size-content]');
      var chart = chartForProduct();
      if (content) {
        content.innerHTML = profile.tab === 'chart'
          ? chartMarkup(chart && Array.isArray(chart.sizes) ? chart.sizes : [])
          : findMarkup(currentProfile(), recommendation(currentProfile(), chart), chart);
      }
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
    var key = input.getAttribute('data-size-measure');
    var value = Number(input.value);
    if (key === 'height') profile.height = profile.unit === 'ft' ? value * 2.54 : value;
    else if (key === 'weight') profile.weight = profile.weightUnit === 'lbs' ? value / 2.2046226218 : value;
    else profile[key] = value;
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
    var p = currentProfile();
    var chart = chartForProduct();
    var estimate = recommendation(p, chart);
    if (tab === 'find') {
      // Never replace the range-input DOM while the user is dragging it:
      // doing so cancels pointer tracking and makes the slider feel jumpy.
      root.querySelectorAll('[data-size-value]').forEach(function (node) {
        var key = node.getAttribute('data-size-value');
        node.innerHTML = key === 'height' ? heightLabel(p) : key === 'weight' ? weightLabel(p) : p[key] + ' <small>cm</small>';
      });
      root.querySelectorAll('[data-size-measure]').forEach(function (input) {
        if (input === document.activeElement) return;
        var key = input.getAttribute('data-size-measure');
        if (key === 'height') { input.min = p.unit === 'ft' ? 55 : 140; input.max = p.unit === 'ft' ? 83 : 210; input.value = heightSliderValue(p); }
        if (key === 'weight') { input.min = p.weightUnit === 'lbs' ? 88 : 40; input.max = p.weightUnit === 'lbs' ? 309 : 140; input.value = weightSliderValue(p); }
      });
      var avatarWrap = root.querySelector('.sm-size-avatar-wrap');
      if (avatarWrap) avatarWrap.innerHTML = avatar(p);
      var estimateBox = root.querySelector('.sm-size-estimate');
      if (estimateBox) {
        var small = estimateBox.querySelector('small');
        var value = estimateBox.querySelector('b');
        if (small) small.textContent = estimate ? 'Based on this seller’s product size chart' : 'Seller size chart needed for a reliable recommendation';
        if (value) value.textContent = estimate || '—';
      }
      var reason = root.querySelector('.sm-size-reason');
      if (estimate && reason) reason.textContent = recommendationReason(p, chart, estimate);
      else if (estimate && !reason) {
        var privacy = root.querySelector('.sm-size-privacy');
        if (privacy) {
          var node = document.createElement('p');
          node.className = 'sm-size-reason';
          node.setAttribute('aria-live', 'polite');
          node.textContent = recommendationReason(p, chart, estimate);
          privacy.parentNode.insertBefore(node, privacy);
        }
      } else if (!estimate && reason) reason.remove();
    }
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