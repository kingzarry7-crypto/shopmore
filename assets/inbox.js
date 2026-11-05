(function () {
  'use strict';
  var styleId = 'shopmore-inbox-upgrade-style';
  if (!document.getElementById(styleId)) {
    var style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      #customer-messages{padding:0!important;overflow:hidden}
      #customer-messages .inbox-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 20px 16px;border-bottom:1px solid #34343a}
      #customer-messages .inbox-head h2{margin:0;color:#f2efe8;font-size:20px}
      #customer-messages .inbox-head p{margin:5px 0 0;color:#a9a59b;font-size:12px}
      #customer-messages .inbox-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      #customer-messages .inbox-enable{border:1px solid #d4af6a;border-radius:999px;background:#d4af6a;color:#111;padding:10px 14px;font-size:11px;font-weight:800}
      #customer-messages .inbox-list{display:grid}
      #customer-messages .inbox-row{display:grid;grid-template-columns:42px minmax(0,1fr) auto;gap:12px;align-items:center;width:100%;padding:15px 18px;border:0;border-bottom:1px solid #303036;border-radius:0;background:transparent!important;color:#f2efe8!important;text-align:left}
      #customer-messages .inbox-row:hover{background:#222226!important}
      #customer-messages .inbox-avatar{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;background:#29272a;color:#d4af6a;font-size:17px}
      #customer-messages .inbox-copy{min-width:0;display:grid;gap:4px}
      #customer-messages .inbox-title{display:flex;align-items:center;gap:7px;min-width:0;font-size:13px;font-weight:750}
      #customer-messages .inbox-preview{overflow:hidden;color:#a9a59b;font-size:11px;text-overflow:ellipsis;white-space:nowrap}
      #customer-messages .inbox-meta{display:grid;justify-items:end;gap:7px;color:#a9a59b;font-size:10px;white-space:nowrap}
      #customer-messages .inbox-unread-dot{width:8px;height:8px;border-radius:50%;background:#d4af6a;display:inline-block;flex:0 0 auto}
      #customer-messages .inbox-detail{padding:18px}
      #customer-messages .inbox-back{padding:8px 0 16px;background:none!important;color:#d4af6a!important;font-size:12px;font-weight:750}
      #customer-messages .inbox-detail h3{margin:8px 0;color:#f2efe8;font-size:20px;line-height:1.3}
      #customer-messages .inbox-detail time{color:#a9a59b;font-size:11px}
      #customer-messages .inbox-body{margin-top:20px;color:#e4e0d8;font-size:14px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}
      #customer-messages .inbox-empty{padding:38px 18px;text-align:center;color:#a9a59b;font-size:12px}
      #customer-messages .inbox-status{font-size:10px;color:#d4af6a}
      @media(max-width:520px){#customer-messages .inbox-head{align-items:flex-start;flex-direction:column;padding:16px}#customer-messages .inbox-row{grid-template-columns:36px minmax(0,1fr) auto;padding:13px 12px;gap:9px}#customer-messages .inbox-avatar{width:36px;height:36px}#customer-messages .inbox-meta{font-size:9px}}
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>'"]/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char];
    });
  }
  function relativeDate(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return '';
    var diff = Date.now() - date.getTime();
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
    return date.toLocaleDateString();
  }
  function decodeKey(value) {
    var padding = '='.repeat((4 - value.length % 4) % 4);
    var base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64), output = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
    return output;
  }
  async function enablePush(button) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      button.textContent = 'Notifications not supported';
      return;
    }
    button.disabled = true;
    try {
      var config = await api('/api/push-subscriptions', undefined, 'GET');
      if (!config.configured || !config.publicKey) throw new Error('Push delivery is not configured on the ShopMore server yet.');
      var permission = Notification.permission;
      if (permission === 'default') permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your phone settings to continue.');
      var registration = await navigator.serviceWorker.ready;
      var subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(config.publicKey)
      });
      await api('/api/push-subscriptions', { subscription: subscription.toJSON() }, 'POST');
      button.textContent = 'Notifications enabled ✓';
      button.disabled = true;
      var status = document.querySelector('#customer-messages .inbox-status');
      if (status) status.textContent = 'This device can now receive ShopMore alerts.';
    } catch (error) {
      button.disabled = false;
      button.textContent = 'Enable phone notifications';
      if (typeof toast === 'function') toast(error.message || 'Could not enable notifications');
    }
  }
  function upgradeInbox(root) {
    if (!root || root.dataset.inboxUpgraded === 'true') return;
    var articles = Array.prototype.slice.call(root.querySelectorAll(':scope > article'));
    if (!articles.length && !root.querySelector(':scope > p')) return;
    root.dataset.inboxUpgraded = 'true';
    var oldHead = root.querySelector('.account-section-head');
    var unread = articles.filter(function (article) { return !!article.querySelector('.status'); }).length;
    var messages = articles.map(function (article) {
      var title = article.querySelector('strong');
      var body = article.querySelector('p');
      var date = article.querySelector('.muted');
      var readButton = article.querySelector('[data-read]');
      return {
        id: readButton ? readButton.getAttribute('data-read') : '',
        title: title ? title.textContent.trim() : 'ShopMore message',
        body: body ? body.textContent.trim() : '',
        dateText: date ? date.textContent.trim() : '',
        dateValue: date ? date.textContent.trim() : '',
        unread: !!article.querySelector('.status')
      };
    });
    var heading = oldHead ? oldHead.querySelector('h2') : null;
    var head = '<div class="inbox-head"><div><h2>Inbox</h2><p>' + unread + ' unread · ' + messages.length + ' total messages</p></div><div class="inbox-actions"><button type="button" class="inbox-enable">Enable phone notifications</button></div></div><div class="inbox-status" style="padding:0 20px 10px" aria-live="polite"></div>';
    root.innerHTML = head + (messages.length ? '<div class="inbox-list" role="list">' + messages.map(function (message, index) {
      return '<button type="button" class="inbox-row" role="listitem" data-inbox-open="' + index + '"><span class="inbox-avatar">✉</span><span class="inbox-copy"><span class="inbox-title">' + escapeHtml(message.title) + (message.unread ? '<i class="inbox-unread-dot" aria-label="Unread"></i>' : '') + '</span><span class="inbox-preview">' + escapeHtml(message.body) + '</span></span><span class="inbox-meta"><time>' + escapeHtml(relativeDate(message.dateValue)) + '</time>' + (message.unread ? '<span>New</span>' : '') + '</span></button>';
    }).join('') + '</div><div class="inbox-detail" hidden></div>' : '<div class="inbox-empty">Your inbox is empty. ShopMore updates and replies will appear here.</div>');
    var enable = root.querySelector('.inbox-enable');
    if (enable) enable.addEventListener('click', function () { enablePush(enable); });
    var list = root.querySelector('.inbox-list'), detail = root.querySelector('.inbox-detail');
    if (!list || !detail) return;
    root.querySelectorAll('[data-inbox-open]').forEach(function (button) {
      button.addEventListener('click', async function () {
        var message = messages[Number(button.dataset.inboxOpen)];
        if (!message) return;
        list.hidden = true;
        detail.hidden = false;
        detail.innerHTML = '<button type="button" class="inbox-back">← Back to inbox</button><time>' + escapeHtml(message.dateText) + '</time><h3>' + escapeHtml(message.title) + '</h3><div class="inbox-body">' + escapeHtml(message.body) + '</div>';
        detail.querySelector('.inbox-back').addEventListener('click', function () { detail.hidden = true; list.hidden = false; });
        if (message.unread && message.id) {
          try {
            await api('/api/messages', { id: message.id }, 'PATCH');
            message.unread = false;
            button.querySelector('.inbox-unread-dot')?.remove();
            var meta = button.querySelector('.inbox-meta');
            if (meta) meta.lastElementChild.textContent = '';
            var count = root.querySelector('.inbox-head p');
            if (count) count.textContent = Math.max(0, unread - 1) + ' unread · ' + messages.length + ' total messages';
          } catch (error) {
            if (typeof toast === 'function') toast('Message opened, but read status could not be saved.');
          }
        }
      });
    });
  }
  function scan() {
    var root = document.getElementById('customer-messages');
    if (root && root.dataset.inboxUpgraded !== 'true') upgradeInbox(root);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
