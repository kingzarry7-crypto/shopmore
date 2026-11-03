const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const css = fs.readFileSync(require.resolve('../assets/product-detail.css'), 'utf8');
const worker = fs.readFileSync(require.resolve('../cloudflare/worker.mjs'), 'utf8');

test('product detail uses balanced columns and lets the image retain its proportions', () => {
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)!important/);
  assert.match(css, /object-fit:contain!important/);
  assert.match(css, /aspect-ratio:1\/1/);
});

test('mobile product detail stacks content and wraps long titles cleanly', () => {
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /overflow-wrap:anywhere/);
  assert.match(css, /line-height:1\.15!important/);
  assert.match(css, /position:static!important/);
});

test('Cloudflare injects the product detail stylesheet into storefront HTML responses', () => {
  assert.match(worker, /new HTMLRewriter\(\)/);
  assert.match(worker, /href="\/assets\/product-detail\.css"/);
  assert.match(worker, /if \(assetResponse\.status !== 404\) return injectProductDetailStyles\(assetResponse\)/);
});

test('Cloudflare injects the responsive stylesheet into storefront HTML', async () => {
  const original = globalThis.HTMLRewriter;
  class TestHTMLRewriter {
    on(selector, handlers) {
      assert.equal(selector, 'head');
      this.handlers = handlers;
      return this;
    }
    transform(response) {
      return response.text().then(body => {
        let appended = '';
        this.handlers.element({ append(value) { appended += value; } });
        return new Response(body.replace('</head>', appended + '</head>'), {
          status: response.status,
          headers: response.headers
        });
      });
    }
  }
  globalThis.HTMLRewriter = TestHTMLRewriter;
  try {
    const { default: worker } = await import('../cloudflare/worker.mjs');
    const response = await worker.fetch(new Request('https://shop.example/'), {
      API_ORIGIN: 'https://backend.example',
      ASSETS: {
        fetch: async () => new Response('<html><head></head><body>Store</body></html>', {
          headers: { 'content-type': 'text/html' }
        })
      }
    });
    assert.match(await response.text(), /href="\/assets\/product-detail\.css"/);
  } finally {
    if (original === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = original;
  }
});
