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
  assert.match(source, /route\.route==="order-detail"\?":\+"\+route\.orderId/);
});

test("order detail page reuses the authenticated My Orders result before refetching", () => {
  assert.match(source, /var cachedOrders=Array\.isArray\(window\.__shopMoreOrders\)\?window\.__shopMoreOrders:\[\]/);
  assert.match(source, /var loadOrders=cachedOrders\.length\?Promise\.resolve\(cachedOrders\):api\("\/api\/orders"/);
  assert.match(source, /var o=orders\.find\(function\(item\)\{return String\(item\.id\)===id;\}\)/);
});
