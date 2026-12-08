const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("mobile hamburger opens an accessible navigation drawer", () => {
  assert.match(html, /<button class="lux-menu"[^>]*data-menu-toggle[^>]*aria-controls="lux-menu-drawer"/);
  assert.match(html, /id="lux-menu-drawer"[^>]*aria-hidden="true"[^>]*inert/);
  assert.match(html, /function openMobileMenu\(\)/);
  assert.match(html, /drawer\.classList\.add\("open"\)/);
  assert.match(html, /toggle\.setAttribute\("aria-expanded","true"\)/);
});

test("drawer exposes key storefront destinations and closes accessibly", () => {
  for (const destination of [
    'href="#/"',
    'href="/shop"',
    'href="#/account"',
    'href="#/account/orders"',
    'href="#/cart"',
    'href="#/settings"',
    'href="#/contact"',
  ]) assert.ok(html.includes(destination), `missing menu destination: ${destination}`);

  assert.match(html, /function closeMobileMenu\(\)/);
  assert.match(html, /drawer\.inert=true/);
  assert.match(html, /menuBackdrop\.onclick=closeMobileMenu/);
  assert.match(html, /if\(e\.key==="Escape"\)\{closeMobileMenu\(\);closeModal\(\)\}/);
});
