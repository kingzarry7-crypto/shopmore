const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const css = fs.readFileSync(require.resolve('../assets/product-detail.css'), 'utf8');
const worker = fs.readFileSync(require.resolve('../cloudflare/worker.mjs'), 'utf8');

test('product detail presents a premium gallery and clear purchase panel', () => {
  assert.match(css, /grid-template-columns:minmax\(0,1\.08fr\) minmax\(360px,\.92fr\)!important/);
  assert.match(css, /object-fit:contain!important/);
  assert.match(css, /aspect-ratio:1\/1\.04!important/);
  assert.match(css, /background:linear-gradient\(145deg,#202024,#19191c\)!important/);
  assert.match(css, /data-detail-add/);
});

test('mobile product detail stacks cleanly and keeps gallery thumbnails scrollable', () => {
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(css, /overflow-x:auto/);
  assert.match(css, /position:static!important/);
  assert.match(css, /@media\(max-width:360px\)/);
});

test('product detail styles respect reduced-motion preferences', () => {
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('Cloudflare injects a cache-busted product detail stylesheet into storefront HTML responses', () => {
  assert.match(worker, /new HTMLRewriter\(\)/);
  assert.match(worker, /href="\/assets\/product-detail\.css\?v=20261107-unified-storefront-v1"/);
  assert.match(worker, /injectProductDetailStyles\(await env\.ASSETS\.fetch\(request\)\)/);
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
      ASSETS: {
        fetch: async () => new Response('<html><head></head><body>Store</body></html>', {
          headers: { 'content-type': 'text/html' }
        })
      }
    });
    assert.match(await response.text(), /href="\/assets\/product-detail\.css\?v=20261107-unified-storefront-v1"/);
  } finally {
    if (original === undefined) delete globalThis.HTMLRewriter;
    else globalThis.HTMLRewriter = original;
  }
});
