const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("My Orders supports opening an order by hash and clean URL", () => {
  assert.match(source, /if\(parts\[0\]==="order"\)return\{route:"order-detail",orderId:parts\[1\]\|\|""\}/);
  assert.match(source, /if\(clean\[0\]==="order"\)return\{route:"order-detail",orderId:safeDecodeRoutePart\(clean\.slice\(1\)\.join\("\/"\)\)\}/);
});

test("order detail navigation has an order-specific render key", () => {
  assert.match(source, /route\.route==="order-detail"\?":"\+route\.orderId/);
});

test("order detail page reuses the authenticated My Orders result before refetching", () => {
  assert.match(source, /var cachedOrders=Array\.isArray\(window\.__shopMoreOrders\)\?window\.__shopMoreOrders:\[\]/);
  assert.match(source, /var loadOrders=cachedOrders\.length\?Promise\.resolve\(cachedOrders\):api\("\/api\/orders"/);
  assert.match(source, /var o=orders\.find\(function\(item\)\{return String\(item\.id\)===id;\}\)/);
});


test("legacy orders URLs resolve to the current Account > My orders panel", () => {
  assert.ok(source.includes('if(clean[0]==="orders")return{route:"account-section",section:"orders"}'));
  assert.ok(source.includes('if(parts[0]==="orders")return{route:"account-section",section:"orders"}'));
  assert.ok(source.includes('function renderAccountSectionPage(section)'));
  assert.ok(source.includes('id="account-orders"'));
  assert.ok(!source.includes('function orders(){'));
  assert.ok(!source.includes('route.route==="orders"?orders()'));
});

test("order detail back actions return to the current Account > My orders panel", () => {
  assert.ok(source.includes('href="#/account/orders">‹ Back to orders'));
  assert.ok(!source.includes('href="#/orders"'));
  assert.ok(!source.includes('href="/orders"'));
});
