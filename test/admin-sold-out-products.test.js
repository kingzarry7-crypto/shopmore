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
