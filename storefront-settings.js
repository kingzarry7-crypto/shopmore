(function () {
  function loadInboxEnhancements() {
    if (document.querySelector('script[data-shopmore-inbox]')) return;
    var script = document.createElement('script');
    script.src = '/assets/inbox.js?v=20261105-inbox-push-v1';
    script.defer = true;
    script.dataset.shopmoreInbox = 'true';
    document.head.appendChild(script);
  }
  async function loadStorefrontSettings() {
    loadInboxEnhancements();
    try {
      const response = await fetch('/api/store-settings', { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      if (!payload || !payload.settings) return;
      window.__shopMoreSettings = payload.settings;
      const announcement = document.querySelector('.promo');
      if (announcement && payload.settings.announcement) announcement.textContent = payload.settings.announcement;
      window.dispatchEvent(new Event('hashchange'));
    } catch (error) {
      console.warn('ShopMore store settings unavailable; checkout server remains authoritative.', error);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadStorefrontSettings, { once: true });
  else loadStorefrontSettings();
})();