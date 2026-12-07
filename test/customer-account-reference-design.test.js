const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const readProfileApi=()=>fs.readFileSync(path.join(root,'api/profile.js'),'utf8');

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

test('Inbox is available in its own section and is not duplicated in the account dashboard',()=>{
 const account=html.slice(html.indexOf('function account()'),html.indexOf('function settingsPage()'));
 const dashboard=account.slice(account.indexOf('sm-account-quick-grid'),account.indexOf('customer-messages'));
 assert.doesNotMatch(dashboard,/<a href="#\/account\/inbox"/);
 assert.doesNotMatch(dashboard,/New messages|Go to inbox/);
 assert.match(html,/id="customer-messages"/);
 assert.match(html,/function renderAccountSectionPage\(section\)[\s\S]*?inbox:\["customer-messages","Inbox"\]/);
});

test('delivery contact action opens ShopMore agent assistant, never courier phone details',()=>{
 assert.match(html,/data-open-inbox-support>▢ Contact ShopMore agent/);
 assert.doesNotMatch(html,/data-inbox-contact|Contact courier/);
 assert.match(html,/document\.querySelectorAll\("\[data-open-inbox-support\],\[data-open-support-chat\]"\)/);
 assert.match(html,/Hello ShopMore agent, I need help with delivery for order/);
});

test('account profile name and approved seller label remain readable over the cover banner',()=>{
 assert.match(html,/#app \.sm-account-profile \.sm-account-profile-copy h1\{color:#fff!important/);
 assert.match(html,/Approved Seller/);
 assert.match(html,/#app \.sm-account-profile \.sm-account-profile-copy \.sm-account-seller-badge\{[^}]*color:#08743b!important/);
 assert.match(html,/content:"ShopMore\\\\A Live Better"!important/);
 assert.match(html,/color:#fff8df!important/);
});

test('cover picture is controlled by a simple plus button and options appear only after tapping it',()=>{
 assert.match(html,/id="account-cover-menu-toggle"[^>]*aria-expanded="false"[^>]*>\+/);
 assert.match(html,/id="account-cover-menu" hidden/);
 assert.match(html,/data-cover-select>Choose photo/);
 assert.match(html,/data-cover-remove/);
 assert.match(html,/coverMenuToggle\.onclick=function/);
 assert.match(html,/coverMenu\.hidden=!coverMenu\.hidden/);
 assert.doesNotMatch(html,/Change cover photo/);
});

test('cover picture removal clears the saved profile URL and removes only the signed-in user cover object',()=>{
 assert.match(html,/api\("\/api\/profile",\{cover_url:null\},"PATCH"\)/);
 assert.match(html,/sb\.storage\.from\("profile-avatars"\)\.remove\(\[objectPath\]\)/);
 assert.match(html,/objectPath\.indexOf\(userId\+"\/cover\."\)===0/);
 assert.match(html,/removeCoverButton\.hidden=true/);
 assert.match(readProfileApi(),/body\.cover_url===null\?'':String\(body\.cover_url\|\|'\)\.trim\(\)/);
});
