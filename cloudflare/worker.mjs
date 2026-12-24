function applySecurityHeaders(response) {
  const headers = new Headers(response.headers);
  // Strip origin/runtime fingerprinting headers before any response leaves the edge.
  for (const name of ['server', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version']) headers.delete(name);
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  // Report-only first: the storefront still has inline scripts and third-party
  // payment/Supabase integrations. Tighten the origin list after reviewing reports.
  headers.set('Content-Security-Policy-Report-Only',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
    "script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; " +
    "img-src 'self' data: blob: https:; font-src 'self' data: https:; " +
    "connect-src 'self' https: wss:; frame-src https:; form-action 'self' https:");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isValidAdminPath(value) {
  if (typeof value !== 'string' || value.length < 12) return false;
  if (!value.startsWith('/') || value.endsWith('/')) return false;
  if (value === '/admin' || value === '/admin.html' || value === '/api') return false;
  if (value.startsWith('/api/') || value.startsWith('/assets/')) return false;
  if (value.includes('..') || value.includes('?') || value.includes('#') || value.includes('\\')) return false;
  return true;
}

async function signedClientIpHeaders(request, env, target) {
  const secret = String(env.SHOPMORE_CLIENT_IP_SECRET || '');
  const ip = String(request.headers.get('CF-Connecting-IP') || '').trim();
  if (secret.length < 32 || !ip || ip.length > 128) return null;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonical = [timestamp, ip, request.method.toUpperCase(), target.pathname + target.search].join('\n');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(canonical));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
  return {
    'x-shopmore-client-ip': ip,
    'x-shopmore-client-ip-ts': timestamp,
    'x-shopmore-client-ip-signature': hex
  };
}

function requiresVerifiedClientIp(pathname) {
  return pathname === '/api/visual-search' ||
    pathname === '/api/support/chat' ||
    pathname === '/api/support/attachment' ||
    pathname === '/api/admin/auth/send-code';
}

function getBackendOrigin(value) {
  const url = new URL(String(value || ''));
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('API_ORIGIN must be an HTTPS origin');
  if (url.pathname !== '/' || url.search || url.hash) throw new Error('API_ORIGIN must be an origin only');
  return url.origin;
}

async function injectProductDetailStyles(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;
  return new HTMLRewriter()
    .on('head', {
      element(element) {
        element.append('<link rel="stylesheet" href="/assets/product-detail.css?v=20261117-product-detail-white-text">', { html: true });
      }
    })
    .transform(response);
}

async function injectHomepageMetadata(response, request, env) {
  const url = new URL(request.url);
  const isShopRoute = url.pathname === '/shop';
  const isHomeRoute = url.pathname === '/' || url.pathname === '/index.html';
  if (!isHomeRoute && !isShopRoute) return response;
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;

  const title = isShopRoute ? 'Shop Products in Nigeria | ShopMore' : 'ShopMore Nigeria | Shop Quality Products & Great Deals Online';
  const description = isShopRoute
    ? 'Browse products on ShopMore Nigeria. Compare clear naira prices, explore categories and find current deals across the store.'
    : 'Shop quality products online in Nigeria. Browse real products, compare clear naira prices and discover deals at ShopMore.';
  const canonical = isShopRoute ? 'https://shopmore.best/shop' : 'https://shopmore.best/';
  const escapeAttribute = value => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');

  let catalogueHtml = '';
  let catalogueJsonLd = '';
  try {
    const origin = getBackendOrigin(env && env.API_ORIGIN);
    const feed = await fetch(new URL('/api/products', origin).toString(), {
      headers: { Accept: 'application/json' },
      cf: { cacheTtl: 60, cacheEverything: true }
    });
    if (!feed.ok) throw new Error('product_feed_http_' + feed.status);
    const payload = await feed.json();
    if (!payload || !Array.isArray(payload.products)) throw new Error('product_feed_invalid');
    const allProducts = payload.products;
    const requestedCategory = String(url.searchParams.get('category') || 'All').trim();
    const query = String(url.searchParams.get('q') || url.searchParams.get('search') || '').trim().toLowerCase();
    const filtered = allProducts.filter(product => {
      if (!product || !isCanonicalProductSlug(product.slug) || !product.title) return false;
      if (isShopRoute && requestedCategory !== 'All' && String(product.category || '').toLowerCase() !== requestedCategory.toLowerCase()) return false;
      if (isShopRoute && query && !(String(product.title) + ' ' + String(product.description || '') + ' ' + String(product.category || '') + ' ' + String(product.brand || '')).toLowerCase().includes(query)) return false;
      return true;
    }).slice(0, isShopRoute ? 24 : 12);

    const cards = filtered.map(product => {
      const slug = String(product.slug);
      const name = String(product.title || 'Shop product');
      const images = Array.isArray(product.images) ? product.images : [];
      const image = String(product.image_url || images[0] || product.image || '');
      const price = Number(product.price);
      const priceText = Number.isFinite(price) && price >= 0
        ? '₦' + price.toLocaleString('en-NG', { maximumFractionDigits: 2 })
        : 'Price available on product page';
      const category = String(product.category || 'ShopMore product');
      return '<article class="shopmore-seo-shop-card"><a href="/product/' + encodeURIComponent(slug) + '" aria-label="View ' + escapeAttribute(name) + '">' +
        (image ? '<img src="' + escapeAttribute(image) + '" alt="' + escapeAttribute(name) + '" loading="lazy" decoding="async">' : '<span aria-hidden="true">🛍</span>') +
        '<h2>' + escapeAttribute(name) + '</h2><p>' + escapeAttribute(category) + '</p><strong>' + priceText + '</strong></a></article>';
    }).join('');

    const categories = ['Fashion', 'Electronics', 'Home', 'Beauty', 'Accessories'];
    const categoryLinks = categories.map(category => '<a href="/shop?category=' + encodeURIComponent(category) + '">' + escapeAttribute(category) + '</a>').join('');
    const heading = isShopRoute ? 'Shop products in Nigeria' : 'Shop quality products in Nigeria';
    const summary = isShopRoute
      ? (query ? 'Search results for ' + query : requestedCategory === 'All' ? 'Browse quality products available from ShopMore Nigeria.' : 'Browse ' + requestedCategory + ' products available from ShopMore Nigeria.')
      : 'Discover products, compare naira prices and shop current deals from ShopMore Nigeria.';
    catalogueHtml = '<section class="shopmore-seo-shop-fallback" data-shopmore-shop-fallback="true" data-shopmore-home-catalogue="' + (isHomeRoute ? 'true' : 'false') + '" aria-label="Shop products">' +
      '<header><p>ShopMore Nigeria</p><h1>' + heading + '</h1><p>' + escapeAttribute(summary) + '</p></header>' +
      '<nav aria-label="Shop categories">' + categoryLinks + '</nav>' +
      (cards ? '<div class="shopmore-seo-shop-grid">' + cards + '</div>' : '<p>No products are available right now. Please check back shortly.</p>') +
      '<p>Showing ' + filtered.length + (isShopRoute ? ' of ' + allProducts.length : '') + ' available products.</p>' +
      '<p><a href="/shop">Browse all products</a></p></section>';
    const itemList = filtered.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: 'https://shopmore.best/product/' + encodeURIComponent(String(product.slug)),
      name: String(product.title || 'Shop product')
    }));
    catalogueJsonLd = '<script id="shopmore-catalogue-jsonld" type="application/ld+json">' +
      JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', name: heading, itemListElement: itemList })
        .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026') +
      '</script>';
  } catch (error) {
    console.log(JSON.stringify({ event: 'homepage_catalogue_fallback_unavailable', route: isShopRoute ? 'shop' : 'home', message: String(error && error.message || error).slice(0, 180) }));
    catalogueHtml = '<section class="shopmore-seo-shop-fallback" data-shopmore-shop-fallback="true"><h1>' +
      (isShopRoute ? 'Shop products in Nigeria' : 'Shop quality products in Nigeria') +
      '</h1><p>Browse quality products and compare clear naira prices on ShopMore Nigeria. Our catalogue is temporarily unavailable; please refresh shortly.</p><p><a href="/shop">Browse the shop</a></p></section>';
  }

  return new HTMLRewriter()
    .on('#app', { element(element) { if (catalogueHtml) element.setInnerContent(catalogueHtml, { html: true }); } })
    .on('title', { element(element) { element.setInnerContent(title); } })
    .on('meta[name="description"]', { element(element) { element.setAttribute('content', description); } })
    .on('head', {
      element(element) {
        element.append(
          '<link rel="canonical" href="' + canonical + '">' +
          '<meta property="og:type" content="website">' +
          '<meta property="og:site_name" content="ShopMore Nigeria">' +
          '<meta property="og:title" content="' + escapeAttribute(title) + '">' +
          '<meta property="og:description" content="' + escapeAttribute(description) + '">' +
          '<meta property="og:url" content="' + canonical + '">' +
          '<meta property="og:locale" content="en_NG">' +
          '<meta name="twitter:card" content="summary">' +
          '<style id="shopmore-crawlable-catalogue-styles">.shopmore-seo-shop-fallback{max-width:1180px;margin:28px auto;padding:20px;color:#17251c;font-family:system-ui,sans-serif}.shopmore-seo-shop-fallback header{margin-bottom:18px}.shopmore-seo-shop-fallback h1{font-size:clamp(26px,4vw,40px);margin:8px 0}.shopmore-seo-shop-fallback nav{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.shopmore-seo-shop-fallback nav a,.shopmore-seo-shop-fallback>p a{padding:8px 12px;border:1px solid #dce5df;border-radius:999px;text-decoration:none;color:#166534}.shopmore-seo-shop-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.shopmore-seo-shop-card{min-width:0;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;background:#fff}.shopmore-seo-shop-card a{display:flex;height:100%;flex-direction:column;color:#17251c;text-decoration:none;padding-bottom:12px}.shopmore-seo-shop-card img{width:100%;height:190px;object-fit:contain;background:#f8faf8}.shopmore-seo-shop-card h2{font-size:14px;line-height:1.4;margin:10px 12px 4px}.shopmore-seo-shop-card p{font-size:12px;color:#64748b;margin:0 12px 8px}.shopmore-seo-shop-card strong{font-size:16px;margin:auto 12px 0;color:#166534}@media(max-width:700px){.shopmore-seo-shop-fallback{padding:14px}.shopmore-seo-shop-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.shopmore-seo-shop-card img{height:145px}}</style>' + catalogueJsonLd,
          { html: true }
        );
      }
    })
    .transform(response);
}
function normalizeProductSlug(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function isCanonicalProductSlug(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value || ''));
}

function logProductSeo(event, fields) {
  console.log(JSON.stringify({ event, ...fields, service: 'shopmore-storefront' }));
}

function markPreviewSeoSkip(response, env, reason) {
  if (String(env.ENVIRONMENT || '').toLowerCase() !== 'preview') return response;
  const headers = new Headers(response.headers);
  headers.set('X-Seo-Skip', reason);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function injectTrustPageNoindex(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;
  const html = await response.text();
  if (/name=["']robots["']/i.test(html)) return new Response(html, response);
  const meta = '<meta name="robots" content="noindex,nofollow">';
  const updated = /<head(?:\s[^>]*)?>/i.test(html) ? html.replace(/<head(?:\s[^>]*)?>/i, match => match + meta) : html;
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  return new Response(updated, { status: response.status, statusText: response.statusText, headers });
}

async function injectProductDetailMetadata(response, request, env) {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/product\/([^/]+)\/?$/);
  const contentType = response.headers.get('content-type') || '';
  if (!match || !contentType.includes('text/html')) return response;

  let incomingSlug;
  try { incomingSlug = decodeURIComponent(match[1]); }
  catch {
    logProductSeo('seo_skip', { reason: 'invalid_product_slug', slug: null, feedSlug: null, feedCount: 0 });
    return markPreviewSeoSkip(response, env, 'invalid_product_slug');
  }
  if (!incomingSlug || incomingSlug.length > 240) {
    logProductSeo('seo_skip', { reason: 'invalid_product_slug', slug: incomingSlug || null, feedSlug: null, feedCount: 0 });
    return markPreviewSeoSkip(response, env, 'invalid_product_slug');
  }

  let stage = 'api_origin_invalid';
  let feedCount = 0;
  try {
    const origin = getBackendOrigin(env.API_ORIGIN);
    stage = 'product_feed_request_failed';
    const feed = await fetch(new URL('/api/products', origin).toString(), {
      headers: { Accept: 'application/json' },
      cf: { cacheTtl: 60, cacheEverything: true }
    });
    if (!feed.ok) {
      const reason = 'product_feed_http_' + feed.status;
      logProductSeo('seo_skip', { reason, slug: incomingSlug, feedSlug: null, feedCount });
      return markPreviewSeoSkip(response, env, reason);
    }

    stage = 'product_feed_invalid_json';
    const payload = await feed.json();
    if (!payload || !Array.isArray(payload.products)) {
      logProductSeo('seo_skip', { reason: 'product_feed_products_missing', slug: incomingSlug, feedSlug: null, feedCount });
      return markPreviewSeoSkip(response, env, 'product_feed_products_missing');
    }

    const products = payload.products;
    feedCount = products.length;
    stage = 'product_slug_not_found';
    const normalizedIncomingSlug = normalizeProductSlug(incomingSlug);
    const product = products.find(item => item &&
      normalizeProductSlug(item.slug) === normalizedIncomingSlug);
    if (!product) {
      // Do not turn a valid product app route into an edge 404 when the SEO feed
      // is temporarily stale; the client loader can retry and show recovery UI.
      logProductSeo('seo_skip', { reason: stage, slug: incomingSlug, feedSlug: null, feedCount });
      return response;
    }

    const feedSlug = String(product.slug || '').trim();
    if (!isCanonicalProductSlug(feedSlug)) {
      logProductSeo('seo_skip', { reason: 'feed_slug_not_canonical', slug: incomingSlug, feedSlug, feedCount });
      return markPreviewSeoSkip(response, env, 'feed_slug_not_canonical');
    }

    const canonical = 'https://shopmore.best/product/' + encodeURIComponent(feedSlug);
    if (incomingSlug !== feedSlug || url.pathname !== '/product/' + feedSlug) {
      logProductSeo('seo_redirect', { reason: 'non_canonical_product_url', slug: incomingSlug, feedSlug, feedCount, canonical });
      return new Response(null, {
        status: 301,
        headers: { Location: canonical, 'Cache-Control': 'public, max-age=300' }
      });
    }

    const cleanText = value => String(value == null ? '' : value)
      .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
    const title = cleanText(product.title) || 'Product';
    const description = cleanText(product.description) ||
      ('Buy ' + title + ' in Nigeria on ShopMore. Check the current NGN price, stock availability and product details.');
    const images = (Array.isArray(product.images) ? product.images : [])
      .concat(product.image_url ? [product.image_url] : [])
      .filter(value => typeof value === 'string' && value.trim())
      .map(value => { try { const imageUrl = new URL(value, url.origin); return /^https?:$/.test(imageUrl.protocol) ? imageUrl.toString() : ''; } catch { return ''; } })
      .filter(Boolean).slice(0, 8);
    const escapeAttribute = value => String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const socialImage = images[0] || '';
    const socialMetadata = [
      '<meta property="og:type" content="product">',
      '<meta property="og:site_name" content="ShopMore Nigeria">',
      '<meta property="og:title" content="' + escapeAttribute(title) + ' | ShopMore Nigeria">',
      '<meta property="og:description" content="' + escapeAttribute(description) + '">',
      '<meta property="og:url" content="' + escapeAttribute(canonical) + '">',
      '<meta name="twitter:card" content="' + (socialImage ? 'summary_large_image' : 'summary') + '">',
      '<meta name="twitter:title" content="' + escapeAttribute(title) + ' | ShopMore Nigeria">',
      '<meta name="twitter:description" content="' + escapeAttribute(description) + '">'
    ];
    if (socialImage) {
      socialMetadata.push('<meta property="og:image" content="' + escapeAttribute(socialImage) + '">');
      socialMetadata.push('<meta property="og:image:alt" content="' + escapeAttribute(title) + '">');
      socialMetadata.push('<meta name="twitter:image" content="' + escapeAttribute(socialImage) + '">');
      socialMetadata.push('<meta name="twitter:image:alt" content="' + escapeAttribute(title) + '">');
    }
    const price = Number(product.price);
    if (!Number.isFinite(price) || price < 0) {
      logProductSeo('seo_skip', { reason: 'invalid_product_price', slug: incomingSlug, feedSlug, feedCount });
      return markPreviewSeoSkip(response, env, 'invalid_product_price');
    }

    const structuredData = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: title,
      description,
      ...(images.length ? { image: images } : {}),
      sku: String(product.id || feedSlug),
      ...(product.brand ? { brand: { '@type': 'Brand', name: cleanText(product.brand) } } : {}),
      ...(product.category ? { category: cleanText(product.category) } : {}),
      url: canonical,
      offers: {
        '@type': 'Offer',
        url: canonical,
        priceCurrency: 'NGN',
        price: String(price),
        availability: Number(product.stock) > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock'
      }
    };
    const jsonLd = JSON.stringify(structuredData)
      .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

    // A crawler must receive meaningful product content in the first HTML
    // response. The SPA replaces this lightweight fallback after its product
    // catalogue loads; it prevents a blank app mount from becoming a Soft 404.
    const priceLabel = '₦' + price.toLocaleString('en-NG', { maximumFractionDigits: 2 });
    const stockLabel = Number(product.stock) > 0 ? 'In stock' : 'Out of stock';
    const fallbackImage = socialImage
      ? '<img src="' + escapeAttribute(socialImage) + '" alt="' + escapeAttribute(title) +
        '" loading="eager" decoding="async" style="display:block;width:100%;height:100%;min-height:260px;object-fit:contain">'
      : '<div aria-hidden="true" style="display:grid;place-items:center;min-height:260px;font-size:64px">🛍</div>';
    const fallbackBrand = product.brand
      ? '<p class="shopmore-seo-product-brand">Brand: <strong>' + escapeAttribute(cleanText(product.brand)) + '</strong></p>'
      : '';
    const fallbackCategory = product.category
      ? '<p class="shopmore-seo-product-category">Category: ' + escapeAttribute(cleanText(product.category)) + '</p>'
      : '';
    const fallbackHtml =
      '<article class="shopmore-seo-product-fallback" data-shopmore-seo-fallback="true" aria-label="Product details">' +
        '<nav class="shopmore-seo-product-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/shop">Shop</a> / <span>' +
          escapeAttribute(title) + '</span></nav>' +
        '<div class="shopmore-seo-product-layout">' +
          '<div class="shopmore-seo-product-image">' + fallbackImage + '</div>' +
          '<div class="shopmore-seo-product-copy">' +
            '<p class="shopmore-seo-product-kicker">ShopMore Nigeria</p>' +
            '<h1>' + escapeAttribute(title) + '</h1>' +
            '<p class="shopmore-seo-product-description">' + escapeAttribute(description) + '</p>' +
            '<p class="shopmore-seo-product-price"><strong>Price:</strong> ' + priceLabel + '</p>' +
            '<p class="shopmore-seo-product-stock"><strong>Availability:</strong> ' + stockLabel + '</p>' +
            fallbackBrand + fallbackCategory +
            '<a class="shopmore-seo-product-link" href="/shop">Browse more products</a>' +
          '</div>' +
        '</div>' +
      '</article>';

    const fallbackStyles = '<style id="shopmore-seo-product-fallback-styles">' +
      '.shopmore-seo-product-fallback{width:min(1180px,calc(100% - 32px));margin:28px auto 56px;color:#17202b}' +
      '.shopmore-seo-product-breadcrumb{font-size:13px;color:#667085;margin:0 0 18px}' +
      '.shopmore-seo-product-breadcrumb a{color:#15803d;text-decoration:none}' +
      '.shopmore-seo-product-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:32px;align-items:start}' +
      '.shopmore-seo-product-image{min-height:300px;display:grid;place-items:center;overflow:hidden;border-radius:18px;background:#f8f6f1}' +
      '.shopmore-seo-product-copy{min-width:0;padding:12px 0}' +
      '.shopmore-seo-product-kicker{margin:0 0 8px;color:#15803d;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}' +
      '.shopmore-seo-product-copy h1{margin:0 0 14px;font-size:clamp(28px,4vw,42px);line-height:1.12;letter-spacing:-.04em}' +
      '.shopmore-seo-product-description{color:#475467;line-height:1.7}' +
      '.shopmore-seo-product-price{font-size:20px;font-weight:800}' +
      '.shopmore-seo-product-stock,.shopmore-seo-product-brand,.shopmore-seo-product-category{color:#475467}' +
      '.shopmore-seo-product-link{display:inline-flex;margin-top:10px;padding:11px 16px;border-radius:10px;background:#123a28;color:#fff;text-decoration:none;font-weight:800}' +
      '@media(max-width:680px){.shopmore-seo-product-layout{grid-template-columns:1fr;gap:18px}.shopmore-seo-product-image{min-height:220px}.shopmore-seo-product-copy{padding:0 2px}.shopmore-seo-product-fallback{margin-top:18px}}' +
      '</style>';

    const transformed = new HTMLRewriter()
      .on('title', {
        element(element) { element.setInnerContent(title + ' | ShopMore Nigeria'); }
      })
      .on('meta[name="description"]', {
        element(element) { element.setAttribute('content', description); }
      })
      .on('head', {
        element(element) {
          element.append(fallbackStyles, { html: true });
          element.append('<link rel="canonical" href="' + canonical + '">', { html: true });
          element.append(socialMetadata.join(''), { html: true });
          element.append('<script id="shopmore-product-jsonld" type="application/ld+json">' +
            jsonLd + '</script>', { html: true });
        }
      })
      .on('div#app', {
        element(element) { element.setInnerContent(fallbackHtml, { html: true }); }
      })
      .transform(response);
    logProductSeo('seo_injected', { reason: 'success', slug: incomingSlug, feedSlug, feedCount, canonical });
    return transformed;
  } catch (error) {
    logProductSeo('seo_error', {
      reason: stage,
      slug: incomingSlug,
      feedSlug: null,
      feedCount,
      message: error && error.message ? String(error.message).slice(0, 240) : String(error).slice(0, 240)
    });
    return markPreviewSeoSkip(response, env, stage);
  }
}

export default {
  async scheduled(_controller, env, context) {
    const task = async () => {
      const secret = String(env.CRON_SECRET || '').trim();
      if (!secret) throw new Error('CRON_SECRET is not configured for scheduled payment cleanup');
      const origin = getBackendOrigin(env.API_ORIGIN);
      const response = await fetch(new URL('/api/cron/release-expired', origin).toString(), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' }
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        throw new Error('Scheduled payment cleanup failed (HTTP ' + response.status + '): ' + detail);
      }
      return response.json();
    };
    const pending = task();
    if (context && typeof context.waitUntil === 'function') context.waitUntil(pending);
    else await pending;
  },
  async fetch(request, env) {
    const response = await (async () => {
    const url = new URL(request.url);
    // Consolidate the www hostname at the edge before routing assets or APIs.
    // Preserve the full path and query string; the apex hostname does not redirect back.
    if (url.hostname.toLowerCase() === 'www.shopmore.best') {
      url.hostname = 'shopmore.best';
      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }
    // Cloudflare Static Assets with auto-trailing-slash resolves /privacy and /terms
    // directly to their .html files. Do not rewrite to .html here: that redirects back
    // to the clean URL and creates a Worker redirect loop.
    const isTrustPage = url.pathname === '/privacy' || url.pathname === '/terms' || url.pathname === '/shipping';
    const isNoindexTrustPage = isTrustPage || url.pathname === '/returns' || url.pathname === '/contact';
    const adminPath = String(env.ADMIN_PATH || '');
    const productImageMatch = url.pathname.match(/^\/images\/([A-Za-z0-9_-]{1,4096})$/);
    if (productImageMatch) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
      }
      let origin;
      try { origin = getBackendOrigin(env.API_ORIGIN); }
      catch { return new Response('Image service unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
      const target = new URL('/api/product-image?key=' + encodeURIComponent(productImageMatch[1]), origin);
      try {
        const upstream = await fetch(new Request(target, request), { cf: { cacheEverything: true, cacheTtl: 86400 } });
        const headers = new Headers(upstream.headers);
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Cross-Origin-Resource-Policy', 'same-site');
        if (upstream.ok) headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
        return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
      } catch {
        return new Response('Image temporarily unavailable', { status: 502, headers: { 'Cache-Control': 'no-store' } });
      }
    }

    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const isPrivateAdmin = isValidAdminPath(adminPath) && url.pathname === adminPath;

    // An empty product slug is not a valid SPA route. Return a real 404
    // before static assets can fall through to the application shell.
    if (/^\/product\/?$/.test(url.pathname)) {
      return new Response('Product not found', {
        status: 404,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/admin.html') {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }

    if (url.pathname === '/apple-touch-icon.png') {
      const iconBase64 = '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';
      const bytes = Uint8Array.from(atob(iconBase64), character => character.charCodeAt(0));
      return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }

    if (isApi || isPrivateAdmin) {
      let origin;
      try { origin = getBackendOrigin(env.API_ORIGIN); }
      catch { return Response.json({ error: 'Shop More backend is not configured' }, { status: 503 }); }
      try {
        const target = new URL(url.pathname + url.search, origin);
        const proxyRequest = new Request(target, request);
        const headers = new Headers(proxyRequest.headers);
        // Forward trusted Cloudflare network geolocation for account security alerts.
        // These values come from request.cf, not caller-controlled request headers.
        const edgeLocation = request.cf || {};
        if (edgeLocation.city) headers.set('cf-ipcity', String(edgeLocation.city).slice(0, 100));
        if (edgeLocation.country) headers.set('cf-ipcountry', String(edgeLocation.country).slice(0, 2).toUpperCase());
        // Never forward caller-supplied assertion headers. The Worker signs the
        // edge-observed client IP for endpoints whose abuse limits depend on it.
        headers.delete('x-shopmore-client-ip');
        headers.delete('x-shopmore-client-ip-ts');
        headers.delete('x-shopmore-client-ip-signature');
        if (requiresVerifiedClientIp(url.pathname)) {
          const assertion = await signedClientIpHeaders(request, env, target);
          if (!assertion) return Response.json({ error: 'This service is temporarily unavailable.' }, { status: 503 });
          for (const [name, value] of Object.entries(assertion)) headers.set(name, value);
        }
        return await fetch(new Request(proxyRequest, { headers }));
      } catch {
        return Response.json({ error: 'Shop More backend is temporarily unavailable' }, { status: 502 });
      }
    }

    if (url.pathname === '/sitemap.xml') {
      let stage = 'api_origin_invalid';
      try {
        const origin = getBackendOrigin(env.API_ORIGIN);
        stage = 'product_feed_request_failed';
        const response = await fetch(new URL('/api/products', origin).toString(), { headers: { Accept: 'application/json' } });
        if (!response.ok) {
          const reason = 'product_feed_http_' + response.status;
          logProductSeo('sitemap_error', { reason, status: response.status });
          return new Response('Sitemap temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }
        stage = 'product_feed_invalid_json';
        const payload = await response.json();
        if (!payload || !Array.isArray(payload.products)) {
          logProductSeo('sitemap_error', { reason: 'product_feed_products_missing' });
          return new Response('Sitemap product feed is invalid', { status: 502, headers: { 'Cache-Control': 'no-store' } });
        }
        const products = payload.products;
        const urls = ['https://shopmore.best/', 'https://shopmore.best/shop'];
        for (const product of products) {
          const slug = String(product && product.slug || '').trim();
          if (isCanonicalProductSlug(slug)) urls.push('https://shopmore.best/product/' + encodeURIComponent(slug));
        }
        const xmlEscape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
        const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          urls.map(loc => '<url><loc>' + xmlEscape(loc) + '</loc></url>').join('') +
          '</urlset>';
        logProductSeo('sitemap_success', { reason: 'success', productCount: products.length, urlCount: urls.length });
        return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
      } catch (error) {
        logProductSeo('sitemap_error', {
          reason: stage,
          message: error && error.message ? String(error.message).slice(0, 240) : String(error).slice(0, 240)
        });
        return new Response('Sitemap temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }

    // HTML and the service worker must never be held by an edge cache.
    // This ensures every visit can discover the newest storefront and worker release.
    const isReleaseCritical = url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/service-worker.js';
    // If deployed with Workers Static Assets, transform HTML before returning it.
    // Keep this direct call explicit so the product stylesheet is injected into every HTML response.
    if (env.ASSETS) {
      // B2B workspace pages are standalone HTML documents, not SPA routes.
      // Cloudflare's auto-trailing-slash handling redirects their .html URLs to
      // clean paths, so let Static Assets resolve those clean paths back to the
      // matching HTML files instead of serving the storefront index shell.
      const isBusinessPage = ['/supplier-application', '/seller-dashboard', '/supplier-listings', '/supplier-orders', '/seller-messages', '/seller-settings', '/wholesale'].includes(url.pathname);
      // Route clean storefront URLs through the SPA shell while leaving real assets and B2B pages untouched.
      const isAppRoute = !isTrustPage && !isBusinessPage && !url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/api/') && !/\.[a-z0-9]{2,8}$/i.test(url.pathname);
      // Request the canonical root URL for SPA routes. Cloudflare Static Assets
      // redirects /index.html to / under its default html_handling mode; fetching
      // /index.html here would send / -> /index.html -> / forever.
      const assetRequest = isAppRoute ? new Request(new URL('/', url.origin), request) : request;
      // Apply the stylesheet injection directly to the original asset response.
      // Product routes use the SPA shell; direct file requests retain their original asset path.
      const styledResponse = isAppRoute
        ? await injectProductDetailStyles(await env.ASSETS.fetch(assetRequest))
        : await injectProductDetailStyles(await env.ASSETS.fetch(request));
      const routeMetadataResponse = await injectHomepageMetadata(styledResponse, request, env);
      const transformedResponse = await injectProductDetailMetadata(routeMetadataResponse, request, env);
      const trustResponse = isNoindexTrustPage ? await injectTrustPageNoindex(transformedResponse) : transformedResponse;
      const headers = new Headers(trustResponse.headers);
      if (isReleaseCritical) headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      else if (url.pathname.startsWith('/assets/')) headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      if (isNoindexTrustPage) headers.set('X-Robots-Tag', 'noindex, nofollow');
      // Preserve the transformed response body while applying the storefront cache policy.
      return new Response(trustResponse.body, {
        status: trustResponse.status,
        statusText: trustResponse.statusText,
        headers
      });
    }

    // Safe fallback for direct API deployments: serve only public files from this repository.
    // Cloudflare caches these responses so GitHub is not fetched on every visit.
    if (url.pathname.includes('..') || url.pathname.includes('\\') || url.pathname.startsWith('//')) {
      return new Response('Not found', { status: 404 });
    }
      const isAppRoute = !url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/api/') && !/\.[a-z0-9]{2,8}$/i.test(url.pathname);
    const path = isTrustPage ? url.pathname.slice(1) + '.html' : (isAppRoute ? 'index.html' : (url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')));
    if (path.split('/').some(part => !part || part.startsWith('.') || part === 'admin.html' || part === 'server.js')) {
      return new Response('Not found', { status: 404 });
    }
    const upstream = new URL('https://raw.githubusercontent.com/kingzarry7-crypto/shopmore/main/' + path);
    try {
      const response = await fetch(upstream.toString(), { cf: { cacheEverything: false, cacheTtl: 0 } });
      if (!response.ok) return new Response('Not found', { status: 404 });
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', isReleaseCritical ? 'no-store, no-cache, must-revalidate, max-age=0' : (url.pathname.startsWith('/assets/') ? 'public, max-age=0, must-revalidate' : 'no-store'));
      headers.set('X-Content-Type-Options', 'nosniff');
      if (isNoindexTrustPage) headers.set('X-Robots-Tag', 'noindex, nofollow');
      const styledResponse = await injectProductDetailStyles(new Response(response.body, { status: 200, headers }));
      const routeMetadataResponse = await injectHomepageMetadata(styledResponse, request, env);
      // Keep product metadata consistent when the Worker serves the repository fallback.
      // Search engines receive Product JSON-LD in the initial HTML response, not after SPA hydration.
      if (isNoindexTrustPage) {
        const metadataResponse = await injectProductDetailMetadata(routeMetadataResponse, request, env);
        return injectTrustPageNoindex(metadataResponse);
      }
      return injectProductDetailMetadata(routeMetadataResponse, request, env);
    } catch {
      return new Response('Storefront temporarily unavailable', { status: 502 });
    }
    })();
    return applySecurityHeaders(response);
  }
};
