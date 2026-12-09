const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const admin = fs.readFileSync('admin.html','utf8');
const api = fs.readFileSync('api/admin/products.js','utf8');

test('admin inventory exposes sold-out products with edit and bulk-delete controls',()=>{
 assert.match(admin,/function isSoldOutAdminProduct\(p\)/);
 assert.match(admin,/function soldOutProductsView\(\)/);
 assert.match(admin,/Sold-out products/);
 assert.match(admin,/data-edit-product=/);
 assert.match(admin,/id="delete-all-sold-out"/);
 assert.match(admin,/Delete all sold out/);
 assert.match(admin,/api\('\/api\/admin\/products',\{ids:rows\.map\(p=>p\.id\)\},'DELETE'\)/);
});

test('bulk delete requires admin access and rechecks current stock before deletion',()=>{
 assert.match(api,/const admin=await requireAdmin\(req,res\);if\(!admin\)return/);
 assert.match(api,/if\(req\.method==='DELETE'\)/);
 assert.match(api,/Deletion stopped: selected product stock has changed/);
 assert.match(api,/product_variants\?select=product_id,stock,active/);
 assert.match(api,/products\?id=/);
});


test('editing a sold-out simple product can set available stock through the audited inventory endpoint',()=>{
 assert.match(admin,/stockLabel\.textContent=hasVariants\?'Stock is managed per variant':'Available stock'/);
 assert.match(admin,/Set to 0 to mark sold out, or enter the new available quantity to restock this product/);
 assert.match(admin,/productStockAdjustment=\{productId:editingId,quantityDelta:stockDelta/);
 assert.match(admin,/api\('\/api\/admin\/inventory',productStockAdjustment\)/);
 assert.match(admin,/Enter a reason for changing product availability/);
 assert.match(api,/Use the audited inventory adjustment action to change existing stock/);
});

test('variant product stock remains edited per option and keeps the audit reason requirement',()=>{
 assert.match(admin,/stockField\.disabled=hasVariants/);
 assert.match(admin,/Update each option stock below; changes require a reason/);
 assert.match(admin,/variant_stock_reason/);
});

test('bulk removal archives order-linked products and deletes only unreferenced products',()=>{
 assert.match(api,/order_items\?select=product_id&product_id=/);
 assert.match(api,/const archivedIds=ids\.filter\(id=>referencedIds\.has\(id\)\)/);
 assert.match(api,/body:JSON\.stringify\(\{active:false\}\)/);
 assert.match(api,/archived:archivedIds\.length/);
 assert.match(api,/foreign key constraint/i);
 assert.match(admin,/Products already included in customer orders will be archived/);
 assert.match(admin,/result\.archived/);
});
