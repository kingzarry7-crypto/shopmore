const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const fixture = require('./fixtures/products-live-api-sample.json');
const workerPath = path.resolve(__dirname, '../cloudflare/worker.mjs');

class TestHTMLRewriter {
  constructor() { this.rules = []; }
  on(selector, handlers) { this.rules.push({ selector, handlers }); return this; }
  async transform(response) {
    let html = await response.text();
    for (const { selector, handlers } of this.rules) {
      if (selector === 'title') {
        html = html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => {
          let value = '';
          handlers.element({ setInnerContent(next) { value = next; } });
          return '<title>' + value + '</title>';
        });
      } else if (selector === 'meta[name="description"]') {
        html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, tag => {
          let content = '';
          handlers.element({ setAttribute(name, value) { if (name === 'content') content = value; } });
          if (/content=["'][^"']*["']/i.test(tag)) return tag.replace(/content=["'][^"']*["']/i, 'content="' + content + '"');
          return tag.replace(/>$/, ' content="' + content + '">');
        });
      } else if (selector === 'head') {
        let appended = '';
        handlers.element({ append(value) { appended += value; } });
        html = html.replace(/<\/head>/i, appended + '</head>');
      } else if (selector === 'div#app') {
        let content = '';
        handlers.element({ setInnerContent(value) { content = value; } });
        html = html.replace('<div id="app"></div>', '<div id="app">' + content + '</div>');
      }
    }
    return new Response(html, { status: response.status, headers: response.headers });
  }
}

test('live product fixture produces one canonical URL across HTML, JSON-LD, and sitemap', async () => {
  const { default: worker } = await import('file://' + workerPath);
  const previousFetch = global.fetch;
  const previousRewriter = global.HTMLRewriter;
  global.HTMLRewriter = TestHTMLRewriter;
  const shell = '<!doctype html><html><head><title>ShopMore</title><meta name="description" content="ShopMore"></head><body><div id="app"></div></body></html>';
  global.fetch = async input => {
    const target = String(input);
    assert.equal(new URL(target).pathname, '/api/products');
    const productsWithShareImage = JSON.parse(JSON.stringify(fixture));
    productsWithShareImage.products[0].images = ['https://cdn.shopmore.best/products/plush-slippers.jpg'];
    return new Response(JSON.stringify(productsWithShareImage), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const env = {
      API_ORIGIN: 'https://api.shopmore.test',
      ENVIRONMENT: 'production',
      ASSETS: { async fetch() { return new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); } }
    };
    const productUrl = 'https://shopmore.best/product/men-s-plush-slippers';
    const productResponse = await worker.fetch(new Request(productUrl), env);
    assert.equal(productResponse.status, 200);
    assert.equal(productResponse.headers.get('X-Seo-Skip'), null);
    const html = await productResponse.text();

    // Search engines and HTML-only fetchers must see real product content before SPA hydration.
    assert.match(html, /data-shopmore-seo-fallback="true"/);
    assert.ok(html.includes('<h1>Men&#39;S Plush Slippers</h1>'));
    assert.ok(html.includes('₦15,555'));
    assert.ok(html.includes('Availability:</strong> In stock'));
    assert.ok(html.includes('plush-slippers.jpg'));

    const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)">/);
    assert.ok(canonicalMatch, 'HTML canonical link must be injected');
    const jsonLdMatch = html.match(/<script id="shopmore-product-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(jsonLdMatch, 'Product JSON-LD must be injected');
    const jsonLd = JSON.parse(jsonLdMatch[1]);
    const canonical = canonicalMatch[1];

    assert.equal(canonical, productUrl);
    assert.match(html, /property="og:type" content="product"/);
    assert.ok(html.includes("property=\"og:title\" content=\"Men&#39;S Plush Slippers | ShopMore Nigeria\""));
    assert.match(html, /property="og:image" content="https:\/\/cdn\.shopmore\.best\/products\/plush-slippers\.jpg"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /name="twitter:image" content="https:\/\/cdn\.shopmore\.best\/products\/plush-slippers\.jpg"/);
    assert.equal(jsonLd.url, canonical, 'canonical URL must equal JSON-LD url');
    assert.equal(jsonLd.offers.url, canonical, 'Offer URL must equal canonical URL');
    assert.equal(jsonLd.name, "Men'S Plush Slippers", 'the real API product must be matched');
    assert.deepEqual(jsonLd.brand, { '@type': 'Brand', name: 'ShopMore' });
    assert.equal(jsonLd.category, 'Fashion');
    assert.equal(jsonLd.offers.priceCurrency, 'NGN');
    assert.ok(html.includes('"priceCurrency":"NGN"'));

    const sitemapResponse = await worker.fetch(new Request('https://shopmore.best/sitemap.xml'), env);
    assert.equal(sitemapResponse.status, 200);
    const sitemap = await sitemapResponse.text();
    const sitemapProductUrl = sitemap.match(/<loc>(https:\/\/shopmore\.best\/product\/men-s-plush-slippers)<\/loc>/);
    assert.ok(sitemapProductUrl, 'sitemap must contain the real product URL');
    assert.equal(sitemapProductUrl[1], canonical, 'sitemap URL must equal HTML canonical and JSON-LD URL');

    for (const nonCanonical of [
      'https://shopmore.best/product/MEN-S-PLUSH-SLIPPERS',
      'https://shopmore.best/product/men-s-plush-slippers/'
    ]) {
      const redirected = await worker.fetch(new Request(nonCanonical), env);
      assert.equal(redirected.status, 301);
      assert.equal(redirected.headers.get('Location'), canonical);
    }
  } finally {
    global.fetch = previousFetch;
    if (previousRewriter === undefined) delete global.HTMLRewriter;
    else global.HTMLRewriter = previousRewriter;
  }
});


test('homepage sends a Nigeria-focused title, description, canonical and social metadata before hydration', async () => {
  const { default: worker } = await import('file://' + workerPath);
  const previousRewriter = global.HTMLRewriter;
  global.HTMLRewriter = TestHTMLRewriter;
  const shell = '<!doctype html><html><head><title>Old title</title><meta name="description" content="Old description"></head><body><main id="app"></main></body></html>';
  try {
    const env = {
      ASSETS: { async fetch() { return new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); } }
    };
    const response = await worker.fetch(new Request('https://shopmore.best/'), env);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<title>ShopMore Nigeria \| Shop Quality Products & Great Deals Online<\/title>/);
    assert.match(html, /name="description" content="Shop quality products online in Nigeria/);
    assert.match(html, /<link rel="canonical" href="https:\/\/shopmore\.best\/">/);
    assert.match(html, /property="og:locale" content="en_NG"/);
    assert.match(html, /name="twitter:card" content="summary"/);
    const shopResponse = await worker.fetch(new Request('https://shopmore.best/shop'), env);
    const shopHtml = await shopResponse.text();
    assert.match(shopHtml, /<title>Shop Products in Nigeria \| ShopMore<\/title>/);
    assert.match(shopHtml, /<link rel="canonical" href="https:\/\/shopmore\.best\/shop">/);
  } finally {
    if (previousRewriter === undefined) delete global.HTMLRewriter;
    else global.HTMLRewriter = previousRewriter;
  }
});

test('empty product slug returns a noindex 404 instead of the SPA shell', async () => {
  const { default: worker } = await import('file://' + workerPath);
  for (const pathname of ['/product/', '/product']) {
    const response = await worker.fetch(new Request('https://shopmore.best' + pathname), {});
    assert.equal(response.status, 404, pathname + ' must return HTTP 404');
    assert.match(response.headers.get('X-Robots-Tag') || '', /noindex/);
    assert.equal(await response.text(), 'Product not found');
  }
});


test('unknown product slug keeps the SPA shell available for client-side recovery', async () => {
  const { default: worker } = await import('file://' + workerPath);
  const previousFetch = global.fetch;
  const previousRewriter = global.HTMLRewriter;
  global.HTMLRewriter = TestHTMLRewriter;
  const shell = '<!doctype html><html><head><title>ShopMore</title><meta name="description" content="ShopMore"></head><body><main id="app"></main></body></html>';
  global.fetch = async () => new Response(JSON.stringify({ products: fixture.products }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });

  try {
    const env = {
      API_ORIGIN: 'https://api.shopmore.test',
      ENVIRONMENT: 'production',
      ASSETS: { async fetch() { return new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); } }
    };
    const response = await worker.fetch(
      new Request('https://shopmore.best/product/nonexistent-slug'),
      env
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Robots-Tag'), null);
    assert.match(await response.text(), /<main id="app"><\/main>/);
  } finally {
    global.fetch = previousFetch;
    if (previousRewriter === undefined) delete global.HTMLRewriter;
    else global.HTMLRewriter = previousRewriter;
  }
});
