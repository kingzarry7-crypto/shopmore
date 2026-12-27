'use strict';
(function () {
  const POINTS_FORMAT = new Intl.NumberFormat('en-NG');
  const escText = value => String(value == null ? '' : value).replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[char]);

  function customerApi(path, body) {
    return window.sb.auth.getSession().then(function (result) {
      const token = result && result.data && result.data.session && result.data.session.access_token;
      if (!token) throw new Error('Please sign in to use ShopMore rewards.');
      return fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body)
      }).then(async function (response) {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'ShopMore rewards are temporarily unavailable.');
        return payload;
      });
    });
  }

  function renderRewardRows(rows) {
    if (!rows.length) return '<div class="sm-loyalty-empty">Your points activity will appear here.</div>';
    return rows.map(function (row) {
      const delta = Number(row.points_delta) || 0;
      const positive = delta > 0;
      const when = row.created_at ? new Date(row.created_at).toLocaleString('en-NG', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
      }) : '';
      return '<article class="sm-loyalty-history-row"><span class="sm-loyalty-history-icon">' +
        (positive ? '✦' : '↗') + '</span><span class="sm-loyalty-history-copy"><strong>' +
        escText(row.description || 'ShopMore rewards activity') + '</strong><small>' +
        escText(when) + '</small></span><b class="' + (positive ? 'is-positive' : 'is-negative') + '">' +
        (positive ? '+' : '') + POINTS_FORMAT.format(delta) + '</b></article>';
    }).join('');
  }

  function renderRedemptions(rows) {
    if (!rows.length) return '<div class="sm-loyalty-empty">Your redeemed rewards and delivery updates will appear here.</div>';
    const labels = { pending: 'Order received', processing: 'Being prepared', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
    return rows.map(function (row) {
      const address = row.delivery_address || {};
      const date = row.created_at ? new Date(row.created_at).toLocaleDateString('en-NG', {
        day: 'numeric', month: 'short', year: 'numeric'
      }) : '';
      return '<article class="sm-loyalty-redemption-row">' +
        (row.product_image_url ? '<img src="' + escText(row.product_image_url) + '" alt="' + escText(row.product_title) + '" loading="lazy">' : '<span class="sm-loyalty-redemption-placeholder">✦</span>') +
        '<span class="sm-loyalty-redemption-copy"><strong>' + escText(row.product_title) + '</strong><small>' +
        escText(date) + ' · ' + POINTS_FORMAT.format(Number(row.points_cost) || 0) + ' points</small>' +
        (row.tracking_code ? '<small>Tracking: ' + escText(row.tracking_code) + '</small>' : '') +
        '<small>' + escText([address.address, address.city, address.state].filter(Boolean).join(', ')) + '</small></span>' +
        '<b class="sm-loyalty-status sm-loyalty-status-' + escText(row.status) + '">' +
        escText(labels[row.status] || row.status) + '</b></article>';
    }).join('');
  }

  window.shopmoreLoyaltyPage = function () {
    if (!window.profile) {
      return typeof window.guestWelcomePage === 'function'
        ? window.guestWelcomePage()
        : '<main class="container page"><section class="panel"><h1>ShopMore Rewards</h1><p>Sign in to view your points and VIP progress.</p><a class="btn primary" href="#/account">My account</a></section></main>';
    }

    return Promise.all([
      window.api('/api/loyalty', undefined, 'GET'),
      window.api('/api/addresses', undefined, 'GET')
    ]).then(function (results) {
      const data = results[0] || {};
      const addresses = Array.isArray(results[1].addresses) ? results[1].addresses : [];
      const account = data.account || {};
      const available = Math.max(0, Number(account.available_points) || 0);
      const lifetime = Math.max(0, Number(account.lifetime_points) || 0);
      const threshold = Math.max(1, Number(data.vipThreshold) || 10000);
      const isVip = Boolean(account.vip_unlocked_at);
      const progress = Math.min(100, Math.round(lifetime / threshold * 100));
      const ledger = Array.isArray(data.ledger) ? data.ledger : [];
      const redemptions = Array.isArray(data.redemptions) ? data.redemptions : [];
      const products = Array.isArray(data.products) ? data.products : [];
      const today = new Date().toISOString().slice(0, 10);
      const checkedIn = ledger.some(item => item.activity_type === 'daily_checkin' &&
        item.created_at && new Date(item.created_at).toISOString().slice(0, 10) === today);

      const addressOptions = addresses.map(address =>
        '<option value="' + escText(address.id) + '">' +
        escText((address.label || 'Address') + ' · ' + (address.recipient_name || '') + ' · ' +
          [address.address, address.city, address.state].filter(Boolean).join(', ')) +
        '</option>'
      ).join('');

      const productCards = products.length ? products.map(function (product) {
        const enough = available >= Number(product.points_cost);
        return '<article class="sm-loyalty-product-card"><a class="sm-loyalty-product-image" href="/product/' +
          encodeURIComponent(product.slug || '') + '">' +
          (product.image_url ? '<img src="' + escText(product.image_url) + '" alt="' + escText(product.title) + '" loading="lazy">' : '<span>ShopMore reward</span>') +
          '</a><div class="sm-loyalty-product-info"><small>' + escText(product.category || 'ShopMore reward') +
          '</small><strong>' + escText(product.title) + '</strong><span class="sm-loyalty-product-points">' +
          POINTS_FORMAT.format(Number(product.points_cost) || 0) + ' points</span>' +
          '<button class="btn primary" type="button" data-shopmore-redeem="' + escText(product.id) +
          '" data-product-title="' + escText(product.title) + '" data-points-cost="' + escText(product.points_cost) +
          '"' + (!enough || !addresses.length ? ' disabled' : '') + '>' +
          (!addresses.length ? 'Add delivery address' : enough ? 'Redeem reward' : 'Not enough points') +
          '</button></div></article>';
      }).join('') : '<div class="sm-loyalty-empty sm-loyalty-empty-wide">New rewards will appear here as products become available.</div>';

      const statusNote = addresses.length ? '' :
        '<p class="sm-loyalty-address-note">Add a saved delivery address before redeeming a reward. <a href="#/account/addresses">Add address →</a></p>';

      return '<main class="container page shopmore-loyalty-page"><div class="sm-loyalty-heading"><div><span>SHOPMORE REWARDS</span><h1>VIP &amp; Points</h1><p>Shop, earn points and unlock more rewards.</p></div><a href="#/account" class="sm-loyalty-back">My account</a></div>' +
        '<section class="sm-loyalty-hero"><div class="sm-loyalty-hero-top"><span class="sm-loyalty-wordmark">shop<em>more</em> <b>✦</b></span>' +
        '<span class="sm-loyalty-vip-pill">' + (isVip ? 'VIP MEMBER' : 'MEMBERSHIP PROGRESS') + '</span></div>' +
        '<div class="sm-loyalty-balance-label">Available points</div><div class="sm-loyalty-balance">' +
        POINTS_FORMAT.format(available) + '</div><div class="sm-loyalty-lifetime">' +
        POINTS_FORMAT.format(lifetime) + ' lifetime points earned</div>' +
        '<div class="sm-loyalty-vip-progress"><div><strong>' + (isVip ? 'VIP unlocked' : 'Your VIP journey') +
        '</strong><span>' + (isVip ? 'You earn 1.5× points on delivered orders.' :
          POINTS_FORMAT.format(Math.max(0, threshold - lifetime)) + ' points to unlock VIP') +
        '</span></div><div class="sm-loyalty-progress-track"><span style="width:' + progress + '%"></span></div></div>' +
        '</section>' +
        '<section class="sm-loyalty-benefits"><div class="sm-loyalty-section-heading"><h2>VIP benefits</h2><span>' +
        (isVip ? 'Unlocked' : 'Earn your way to VIP') + '</span></div><div class="sm-loyalty-benefit-grid">' +
        '<article><i>✦</i><strong>1.5× points</strong><span>Earn more on every paid order after delivery.</span></article>' +
        '<article><i>♛</i><strong>VIP status</strong><span>A lasting VIP badge on your ShopMore rewards account.</span></article>' +
        '<article><i>🎁</i><strong>Points Mall</strong><span>Exchange points for products and special rewards.</span></article>' +
        '</div></section>' +
        '<section class="sm-loyalty-checkin"><div><span>DAILY REWARD</span><strong>Check in and earn 10 points</strong><small>Come back tomorrow for another check-in.</small></div>' +
        '<button type="button" class="btn primary" data-shopmore-checkin' + (checkedIn ? ' disabled' : '') +
        '>' + (checkedIn ? 'Checked in ✓' : 'Check in +10') + '</button></section>' +
        '<section class="sm-loyalty-earning"><div class="sm-loyalty-section-heading"><div><h2>Ways to earn points</h2><p>Earn points as you shop and take part in the ShopMore community.</p></div></div>' +
        '<div class="sm-loyalty-earning-list">' +
        '<article><span>✦</span><div><strong>Welcome reward</strong><small>New ShopMore customers receive a one-time 100 points.</small></div><b>+100</b></article>' +
        '<article><span>🛍</span><div><strong>Completed purchases</strong><small>Earn 4 points per ₦100 on a paid order after it is delivered. VIP members earn 1.5×.</small></div><b>4%</b></article>' +
        '<article><span>✎</span><div><strong>Approved product review</strong><small>Earn points when your product review is approved.</small></div><b>+200</b></article>' +
        '<article><span>▧</span><div><strong>Review with photos</strong><small>Add photos to an approved review to receive a bonus.</small></div><b>+200</b></article>' +
        '<article><span>☼</span><div><strong>Daily check-in</strong><small>Check in once each day to keep earning.</small></div><b>+10</b></article>' +
        '</div></section>' +
        '<section class="sm-loyalty-mall"><div class="sm-loyalty-section-heading"><div><span>SHOPMORE REWARDS</span><h2>Points Mall</h2><p>Choose a reward and redeem it with your points.</p></div>' +
        '<b>' + products.length + ' rewards</b></div>' + statusNote +
        '<div class="sm-loyalty-address-select">' + (addresses.length ?
          '<label for="shopmore-loyalty-address">Deliver my reward to</label><select id="shopmore-loyalty-address" data-loyalty-address>' + addressOptions + '</select>' :
          '<a href="#/account/addresses">Add a delivery address to redeem rewards →</a>') +
        '</div><div class="sm-loyalty-product-grid">' + productCards + '</div></section>' +
        '<section class="sm-loyalty-history"><div class="sm-loyalty-section-heading"><div><h2>Points history</h2><p>Your earned and redeemed points.</p></div></div>' +
        '<div class="sm-loyalty-history-list">' + renderRewardRows(ledger) + '</div></section>' +
        '<section class="sm-loyalty-history"><div class="sm-loyalty-section-heading"><div><h2>Redeemed rewards</h2><p>Follow the status of your Points Mall orders.</p></div></div>' +
        '<div class="sm-loyalty-redemptions-list">' + renderRedemptions(redemptions) + '</div></section>' +
        '<p class="sm-loyalty-footnote">Points are earned from completed purchases and approved activities. Cancelled reward orders return the points used.</p>' +
        '<div class="sm-loyalty-live-status" data-loyalty-status role="status" aria-live="polite"></div></main>';
    }).catch(function (error) {
      console.error('ShopMore loyalty page unavailable:', error);
      return '<main class="container page"><section class="panel"><h1>ShopMore Rewards</h1><p>We could not load your points right now.</p><p class="muted">' +
        escText(error.message || 'Please try again.') + '</p><button class="btn primary" type="button" onclick="render(true)">Try again</button></section></main>';
    });
  };

  function showStatus(message, isError) {
    const target = document.querySelector('[data-loyalty-status]');
    if (!target) return;
    target.textContent = message;
    target.classList.toggle('is-error', Boolean(isError));
  }

  document.addEventListener('click', async function (event) {
    const checkin = event.target.closest('[data-shopmore-checkin]');
    const redeem = event.target.closest('[data-shopmore-redeem]');
    if (!checkin && !redeem) return;
    event.preventDefault();

    const button = checkin || redeem;
    if (button.disabled) return;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = checkin ? 'Saving…' : 'Redeeming…';

    try {
      let payload;
      if (checkin) {
        payload = await customerApi('/api/loyalty', { action: 'checkin' });
        showStatus(payload.message || 'Your check-in has been saved.', false);
      } else {
        const address = document.querySelector('[data-loyalty-address]');
        if (!address || !address.value) throw new Error('Add or choose a saved delivery address first.');
        const title = button.dataset.productTitle || 'this reward';
        const cost = POINTS_FORMAT.format(Number(button.dataset.pointsCost) || 0);
        if (!window.confirm('Redeem ' + title + ' for ' + cost + ' points?')) {
          button.disabled = false;
          button.textContent = original;
          return;
        }
        if (!window.crypto || typeof window.crypto.randomUUID !== 'function') {
          throw new Error('Secure redemption is not available in this browser. Please update your browser and try again.');
        }
        // Keep the same request ID after a network error so a retry cannot debit twice.
        button.dataset.requestId = button.dataset.requestId || window.crypto.randomUUID();
        payload = await customerApi('/api/loyalty', {
          action: 'redeem',
          productId: button.dataset.shopmoreRedeem,
          addressId: address.value,
          requestId: button.dataset.requestId
        });
        showStatus('Reward redeemed successfully. You can follow its progress below.', false);
      }
      if (typeof window.render === 'function') window.render(true);
    } catch (error) {
      showStatus(error.message || 'The action could not be completed. Please try again.', true);
      button.disabled = false;
      button.textContent = original;
    }
  });
})();
