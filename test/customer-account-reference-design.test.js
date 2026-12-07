const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

test('customer account renders one redesigned profile dashboard without legacy profile chrome',()=>{
 assert.match(html,/sm-account-reference/);
 assert.match(html,/sm-account-quick-grid/);
 assert.match(html,/sm-account-overview-head/);
 assert.match(html,/sm-account-grow/);
 assert.doesNotMatch(html,/aria-label="Change profile photo"/);
 assert.doesNotMatch(html,/shopmore-profile-hero" aria-label="Customer profile"/);
});

test('customers can upload a cover image and see it over the account profile banner',()=>{
 assert.match(html,/id="account-cover-file"[^>]*accept="image\/jpeg,image\/png,image\/webp"/);
 assert.match(html,/class="sm-account-cover-image" src="'\+esc\(prof\.cover_url\|\|""\)\+'/);
 assert.match(html,/file\.size>8\*1024\*1024/);
 assert.match(html,/sb\.storage\.from\("profile-avatars"\)\.upload\(path,file/);
 assert.match(html,/api\("\/api\/profile",\{cover_url:publicUrl\},"PATCH"\)/);
});

test('approved seller badge uses green styling and account growth banner follows supplier status',()=>{
 assert.match(html,/#app \.sm-account-seller-badge\{[^}]*background:#dcfce7;color:#08743b/);
 assert.ok(html.indexOf("'+(supplierApplication?")<html.indexOf('<section class="sm-account-grow">'));
 assert.match(html,/Grow your business with ShopMore/);
});

test('account removes the duplicate lower overview and links the business banner to the ShopMore guide',()=>{
 assert.doesNotMatch(html,/<div class="panel account-panel account-section-empty" id="account-section-empty">/);
 assert.match(html,/<a href="#\/about">Learn more/);
 assert.match(html,/id="smCrownGold"/);
 assert.match(html,/SELL WITH SHOPMORE/);
 assert.match(html,/Apply to become a ShopMore supplier/);
});

test('account cover URL has a matching live profiles column and tracked migration',()=>{
 const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261207110616_add_customer_profile_cover_url.sql'),'utf8');
 assert.match(migration,/add column if not exists cover_url text not null default ''/);
 assert.match(html,/api\("\/api\/profile",\{cover_url:publicUrl\},"PATCH"\)/);
});
