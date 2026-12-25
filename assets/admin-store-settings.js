(function () {
  const fields = [
    ['store_name', 'Store name', 'text'],
    ['support_email', 'Support email', 'email'],
    ['support_phone', 'Support phone', 'tel'],
    ['announcement', 'Store announcement / delivery banner', 'text'],
    ['social_facebook_url', 'Facebook profile URL', 'url'],
    ['social_youtube_url', 'YouTube channel URL', 'url'],
    ['social_tiktok_url', 'TikTok profile URL', 'url'],
    ['social_instagram_url', 'Instagram profile URL', 'url'],
    ['social_x_url', 'X profile URL', 'url'],
    ['social_linkedin_url', 'LinkedIn profile URL', 'url'],
    ['popup_image_url', 'Promotion image URLs (one per line)', 'textarea'],
    ['popup_eyebrow', 'Small label above headline', 'text'],
    ['popup_title', 'Popup headline', 'text'],
    ['popup_description', 'Popup description', 'text'],
    ['popup_button_label', 'Button text', 'text'],
    ['popup_button_url', 'Button destination (URL or /path)', 'text'],
    ['popup_starts_at', 'Promotion starts (optional)', 'datetime-local'],
    ['popup_ends_at', 'Promotion ends (optional)', 'datetime-local'],
    ['popup_delay_seconds', 'Seconds before popup appears', 'number'],
    ['popup_max_per_day', 'Popup appearances per visitor per day (1–10)', 'number'],
    ['flash_text_lines', 'Flash Sale rotating messages (one per line)', 'textarea']
  ];
  let current = null;
  const dateValue = value => { if (!value) return ''; const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function addTab() {
    const tabs = document.querySelector('.tabs');
    if (!tabs || tabs.querySelector('[data-tab="settings"]')) return;
    const button = document.createElement('button');
    button.className = 'tab';
    button.dataset.tab = 'settings'; // data-tab = 'settings'
    button.textContent = 'Store & checkout';
    tabs.insertBefore(button, tabs.children[1] || null);
  }
  function render() {
    const view = document.querySelector('#admin-view');
    if (!view) return;
    view.innerHTML = '<section class="panel"><h2>Store settings</h2><p class="muted small">Changes affect new checkouts. Existing orders keep their original shipping totals. Account details are displayed to customers as payment instructions; never enter passwords, PINs or API keys here.</p><div id="store-settings-error" class="notice hidden" role="alert"></div><form id="store-settings-form" class="grid2">' +
      '<div class="field full"><h3>Minimum checkout amount</h3><p class="muted small">This controls the products subtotal customers must reach before checkout and WhatsApp ordering unlock. The current default is ₦15,000. Change the amount and save below, or switch the requirement OFF to remove the minimum.</p></div>' +
      '<div class="field"><label for="store-setting-minimum_order_amount">Minimum checkout amount (NGN)</label><input id="store-setting-minimum_order_amount" name="minimum_order_amount" type="number" min="0" max="100000000" step="1" value="'+esc(current && current.minimum_order_amount != null ? current.minimum_order_amount : 15000)+'"></div>' +
      '<div class="field"><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="minimum_order_enabled" id="store-setting-minimum_order_enabled" '+((!current || current.minimum_order_enabled !== false)?'checked':'')+' style="width:18px;height:18px"> Minimum checkout requirement ON</label><small class="muted">ON = enforce the amount above. OFF = allow checkout at any products subtotal.</small></div>' +
      fields.map(([key,label,type]) => '<div class="field '+(['popup_description','popup_image_url','flash_text_lines'].includes(key)?'full':'')+'"><label for="store-setting-'+key+'">'+label+'</label>'+(key==='popup_description'||key==='popup_image_url'||key==='flash_text_lines'?'<textarea id="store-setting-'+key+'" name="'+key+'" rows="'+(key==='popup_image_url'?3:4)+'" maxlength="'+(key==='popup_image_url'?6000:(key==='flash_text_lines'?900:700))+'" placeholder="'+(key==='popup_image_url'?'Paste image URLs, one per line':(key==='flash_text_lines'?'Flash Sale&#10;30% Off&#10;Today Only&#10;Shop Now&#10;shopmore.best':''))+'">'+esc(current ? current[key] : '')+'</textarea>':'<input id="store-setting-'+key+'" name="'+key+'" type="'+type+'" '+(type==='number'?(key==='popup_max_per_day'?'min="1" max="10" step="1"':'min="0" step="1"'):'')+' value="'+esc(current ? (type==='datetime-local'?dateValue(current[key]):current[key]) : '')+'">')+'</div>').join('') +
      '<div class="field full"><div class="notice"><strong>Social media links</strong><br>Add your Facebook, Instagram, X, YouTube, TikTok and LinkedIn profile URLs here. Their logos will automatically appear in the ShopMore footer when a link is saved. Leave a field empty to hide that logo.</div></div>' +
      '<div class="field full"><label for="popup-image-file">Add promotion images</label><input id="popup-image-file" type="file" accept="image/*" multiple><small class="muted">Select multiple images (up to 8 MB each). They will slide automatically. Or paste image URLs above, one per line.</small><div id="popup-image-preview" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+(current && current.popup_image_url?String(current.popup_image_url).split(/\r?\n/).filter(Boolean).map(url=>'<img src="'+esc(url)+'" alt="Promotion preview" style="display:block;max-width:220px;max-height:120px;object-fit:contain;border:0;border-radius:0">').join(''):'')+'</div></div>' + '<div class="field full"><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="popup_enabled" id="store-setting-popup_enabled" '+(current && current.popup_enabled?'checked':'')+' style="width:18px;height:18px"> Enable automatic promotional popup</label><p class="muted small">Customers see this image-and-details advertisement after the delay, up to your daily limit on each browser.</p></div>' +
      '<div class="field full"><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="flash_text_enabled" id="store-setting-flash_text_enabled" '+(current && current.flash_text_enabled?'checked':'')+' style="width:18px;height:18px"> Enable Flash Sale rotating text</label><p class="muted small">When enabled, these messages rotate inside the orange Flash Sale panel on the homepage. They do not cover the screen, and there is no daily display limit.</p></div>' +
      '<div class="field full"><div class="notice">Use a clear promotional image (recommended 1200 × 800). Add an image URL, write your offer details, and set optional start/end dates. The popup is disabled until you turn it on.</div></div>' +
      '<div class="field full"><h3>Delivery settings</h3><p class="muted small">These values control the delivery information shown to shoppers and the delivery charge used at checkout.</p></div>' +
      '<div class="field"><label for="store-setting-shipping_fee">Standard delivery fee (NGN)</label><input id="store-setting-shipping_fee" name="shipping_fee" type="number" min="0" step="1" value="'+esc(current ? current.shipping_fee : 2000)+'"></div>' +
      '<div class="field"><label for="store-setting-free_shipping_from">Free delivery from (NGN)</label><input id="store-setting-free_shipping_from" name="free_shipping_from" type="number" min="0" step="1" value="'+esc(current ? current.free_shipping_from : 75000)+'"></div>' +
      '<div class="field full"><label for="store-setting-delivery_areas">Location delivery rates</label><textarea id="store-setting-delivery_areas" name="delivery_areas" rows="8" placeholder="Ikeja, Lagos, 2500&#10;Lekki, Lagos, 3000&#10;Owerri, Imo, 2000">'+esc((current && Array.isArray(current.delivery_areas) ? current.delivery_areas : []).map(area => typeof area === 'string' ? area + ', ' + Number(current.shipping_fee || 2000) : [area.city, area.state, area.fee].join(', ')).join('\n'))+'</textarea><small class="muted">One location per line: City, State, delivery fee in NGN. Exact city-and-state matches use their own fee. Locations without a configured rate use the standard delivery fee above. Existing orders are not repriced.</small></div>' +
      '<div class="field full"><div class="notice" role="status"><strong>Delivery coverage: all Nigeria</strong><br>Add a separate fee for each city or delivery area. The standard fee is the fallback for locations you have not listed.</div></div>' +
      '<div class="row field full"><button class="btn primary" type="submit">Save store settings</button><button class="btn light" type="button" id="reload-store-settings">Reload</button></div></form></section>';
    document.querySelector('#store-settings-form').addEventListener('submit', save);
    document.querySelector('#popup-image-file')?.addEventListener('change', async event => {
      const files = Array.from(event.target.files || []);
      if (!files.length) return;
      const input = document.querySelector('#store-setting-popup_image_url');
      const preview = document.querySelector('#popup-image-preview');
      const label = event.target.previousElementSibling;
      try {
        event.target.disabled = true;
        label.textContent = 'Uploading ' + files.length + ' image(s)…';
        if (typeof window.shopmoreUploadPromotionImage !== 'function') throw new Error('Image uploader is unavailable. Refresh the admin page and try again.');
        const urls = input.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
        for (const file of files) {
          if (file.size > 8 * 1024 * 1024) throw new Error(file.name + ' is larger than 8 MB');
          const url = await window.shopmoreUploadPromotionImage(file);
          if (!urls.includes(url)) urls.push(url);
        }
        input.value = urls.slice(0, 10).join('\n');
        preview.innerHTML = urls.slice(0, 10).map(url => '<img src="'+esc(url)+'" alt="Promotion preview" style="display:block;max-width:220px;max-height:120px;object-fit:contain;border:0;border-radius:0">').join('');
        label.textContent = urls.length + ' promotion image(s) ready';
      } catch (error) {
        if (typeof msg === 'function') msg(error.message || 'Image upload failed');
        label.textContent = 'Add promotion images';
      } finally { event.target.disabled = false; event.target.value = ''; }
    });

    document.querySelector('#reload-store-settings').addEventListener('click', load);
  }
  let loadRequestId = 0;
  async function load() {
    const view = document.querySelector('#admin-view');
    if (!view) return;
    const requestId = ++loadRequestId;
    view.innerHTML = '<section class="panel"><p>Loading store settings…</p></section>';
    let timeoutId;
    try {
      if (typeof api !== 'function') throw new Error('Admin API is not ready. Refresh the admin page and try again.');
      const request = api('/api/admin/store-settings', undefined, 'GET');
      const result = await Promise.race([
        request,
        new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Store settings took too long to load. Check your connection and tap Retry.')), 15000);
        })
      ]);
      if (requestId !== loadRequestId) return;
      if (!result || !result.settings || typeof result.settings !== 'object') {
        throw new Error('The server returned an incomplete store settings response. Tap Retry.');
      }
      current = result.settings;
      render();
    } catch (error) {
      if (requestId !== loadRequestId) return;
      view.innerHTML = '<section class="panel"><h2>Store settings</h2><div class="notice" role="alert">'+esc(error.message || 'Could not load store settings')+'</div><button class="btn light" id="reload-store-settings" type="button">Retry</button></section>';
      const retry = document.querySelector('#reload-store-settings');
      if (retry) retry.addEventListener('click', load);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.minimum_order_enabled = form.querySelector('[name="minimum_order_enabled"]').checked;
    data.minimum_order_amount = Number(data.minimum_order_amount);
    data.shipping_fee = Number(data.shipping_fee);
    data.free_shipping_from = Number(data.free_shipping_from);
    data.popup_enabled = form.querySelector('[name="popup_enabled"]').checked;
    data.flash_text_enabled = form.querySelector('[name="flash_text_enabled"]').checked;
    data.popup_delay_seconds = Number(data.popup_delay_seconds || 2);
    data.popup_max_per_day = Math.max(1, Math.min(10, Number(data.popup_max_per_day || 1)));
    data.delivery_areas = String(data.delivery_areas || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
      const parts = line.split(',');
      const feeText = parts[2] == null ? '' : parts[2].trim();
      return { city: parts[0] ? parts[0].trim() : '', state: parts[1] ? parts[1].trim() : '', fee: feeText };
    });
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
  window.loadAdminStoreSettings = load;
  document.addEventListener('DOMContentLoaded', addTab);
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-open-popup-settings]');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    load();
  }, true);
  if (document.readyState !== 'loading') addTab();
})();