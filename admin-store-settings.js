(function () {
  const fields = [
    ['store_name', 'Store name', 'text'],
    ['support_email', 'Support email', 'email'],
    ['support_phone', 'Support phone', 'tel'],
    ['announcement', 'Store announcement / delivery banner', 'text'],
    ['shipping_fee', 'Standard shipping fee (NGN)', 'number'],
    ['free_shipping_from', 'Free shipping threshold (NGN)', 'number'],
    ['opay_account_name', 'OPay account name', 'text'],
    ['opay_account_number', 'OPay account number', 'text'],
    ['palmpay_account_name', 'PalmPay account name', 'text'],
    ['palmpay_account_number', 'PalmPay account number', 'text']
  ];
  let current = null;
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function addTab() {
    const tabs = document.querySelector('.tabs');
    if (!tabs || tabs.querySelector('[data-tab="settings"]')) return;
    const button = document.createElement('button');
    button.className = 'tab';
    button.dataset.tab = 'settings';
    button.textContent = 'Store settings';
    tabs.appendChild(button);
  }
  function render() {
    const view = document.querySelector('#admin-view');
    if (!view) return;
    view.innerHTML = '<section class="panel"><h2>Store settings</h2><p class="muted small">Changes affect new checkouts. Existing orders keep their original shipping totals. Account details are displayed to customers as payment instructions; never enter passwords, PINs or API keys here.</p><div id="store-settings-error" class="notice hidden" role="alert"></div><form id="store-settings-form" class="grid2">' +
      fields.map(([key,label,type]) => '<div class="field"><label for="store-setting-'+key+'">'+label+'</label><input id="store-setting-'+key+'" name="'+key+'" type="'+type+'" '+(type==='number'?'min="0" step="1"':'')+' value="'+esc(current ? current[key] : '')+'"></div>').join('') +
      '<div class="field full"><label for="store-setting-delivery_areas">Delivery areas (City, State — one per line, e.g. Ikeja, Lagos)</label><textarea id="store-setting-delivery_areas" name="delivery_areas" rows="4">'+esc((current && current.delivery_areas || []).join('\n'))+'</textarea></div>' +
      '<div class="row field full"><button class="btn primary" type="submit">Save store settings</button><button class="btn light" type="button" id="reload-store-settings">Reload</button></div></form></section>';
    document.querySelector('#store-settings-form').addEventListener('submit', save);
    document.querySelector('#reload-store-settings').addEventListener('click', load);
  }
  async function load() {
    const view = document.querySelector('#admin-view');
    view.innerHTML = '<section class="panel"><p>Loading store settings…</p></section>';
    try {
      const result = await api('/api/admin/store-settings', undefined, 'GET');
      current = result.settings;
      render();
    } catch (error) {
      view.innerHTML = '<section class="panel"><h2>Store settings</h2><div class="notice" role="alert">'+esc(error.message || 'Could not load store settings')+'</div><button class="btn light" id="reload-store-settings">Retry</button></section>';
      document.querySelector('#reload-store-settings').addEventListener('click', load);
    }
  }
  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.shipping_fee = Number(data.shipping_fee);
    data.free_shipping_from = Number(data.free_shipping_from);
    data.delivery_areas = String(data.delivery_areas || '').split('\n').map(s => s.trim()).filter(Boolean);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      const result = await api('/api/admin/store-settings', data, 'PUT');
      current = result.settings;
      render();
      if (typeof msg === 'function') msg('Store settings saved');
    } catch (error) {
      const notice = document.querySelector('#store-settings-error');
      notice.textContent = error.message || 'Could not save store settings';
      notice.classList.remove('hidden');
      button.disabled = false;
      button.textContent = 'Save store settings';
    }
  }
  document.addEventListener('DOMContentLoaded', addTab);
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-tab="settings"]');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab === button));
    load();
  }, true);
  if (document.readyState !== 'loading') addTab();
})();