const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');

test('Kitty activity indicator cycles through thinking, working and preparing states until the reply arrives',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 assert.match(widget,/Kitty is thinking/);
 assert.match(widget,/Kitty is working through your request/);
 assert.match(widget,/Kitty is preparing your answer/);
 assert.match(widget,/setInterval\(/);
 assert.match(widget,/clearInterval\(/);
 assert.match(widget,/typing\(false\)/);
});

test('ShopMore assistant is branded consistently as Kitty in chat, greetings, typing and AI responses',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const api=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const migration=fs.readFileSync(path.join(root,'supabase/migrations/202701020001_name_shopmore_assistant_kitty.sql'),'utf8');
 assert.ok(widget.includes('<strong>Kitty</strong>'));
 assert.match(widget,/aria-label="Open Kitty AI shopping assistant"/);
 assert.ok(widget.includes("Hi, I'm Kitty 😊 Welcome to ShopMore."));
 assert.match(widget,/Kitty is thinking/);
 assert.match(api,/You are Kitty, the ShopMore AI shopping assistant/);
 assert.match(api,/Hello! 👋 I'm Kitty, your ShopMore shopping assistant/);
 assert.match(migration,/assistant_name = 'Kitty'/);
 assert.match(migration,/then 'Hello! 👋 I''m Kitty, your ShopMore shopping assistant/);
});

test('support database is private and only the trusted server role has table access',()=>{
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/202611090001_shopmore_ai_customer_support.sql'),'utf8');
 for(const table of ['support_conversations','support_messages','support_faqs','support_settings'])assert.match(sql,new RegExp('alter table public\\.'+table+' enable row level security'));
 assert.match(sql,/revoke all on public\.support_conversations, public\.support_messages, public\.support_faqs, public\.support_settings from anon, authenticated/i);
 assert.match(sql,/grant all on public\.support_conversations, public\.support_messages, public\.support_faqs, public\.support_settings to service_role/i);
 assert.match(sql,/values\('support-attachments','support-attachments',false/i);
});

test('customer support APIs enforce conversation ownership and admin allowlisting',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const admin=fs.readFileSync(path.join(root,'api/admin/support.js'),'utf8');
 const upload=fs.readFileSync(path.join(root,'api/support/attachment.js'),'utf8');
 assert.match(chat,/currentUser\(req\)/);
 assert.match(chat,/guest_access_hash=eq\./);
 assert.match(chat,/user_id=eq\./);
 assert.match(chat,/VERIFIED_ORDER_CONTEXT|verifiedOrder/);
 assert.match(chat,/Never invent an order status/i);
 assert.match(admin,/requireAdmin\(req,res\)/);
 assert.match(upload,/guest_access_hash=eq\./);
 assert.match(upload,/3\*1024\*1024/);
});

test('storefront support widget and Cloudflare build assets are wired together',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const build=fs.readFileSync(path.join(root,'scripts/build-cloudflare.js'),'utf8');
 const pipeline=fs.readFileSync(path.join(root,'.buildkite/pipeline.yml'),'utf8');
 assert.match(html,/support-chat\.css/);
 assert.match(html,/support-chat\.js/);
 assert.match(build,/support-chat\.js/);
 assert.match(build,/support-chat\.css/);
 assert.match(pipeline,/node --check support-chat\.js/);
 assert.match(pipeline,/npm test/);
 assert.match(pipeline,/key: "deploy-cloudflare"/);
});


test('ShopMore assistant avatar is shipped, cache-busted, and has a visible fallback',()=>{
 const fs=require('node:fs');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const build=fs.readFileSync(path.join(root,'scripts/build-cloudflare.js'),'utf8');
 assert.ok(fs.existsSync(path.join(root,'shopmore-assistant-avatar.svg')),'assistant avatar image must exist');
 assert.match(build,/shopmore-assistant-avatar\.svg/);
 assert.doesNotMatch(build,/shopmore-assistant-avatar\.jpg/);
 assert.match(widget,/shopmore-assistant-avatar\.svg\?v=20270102-orb-motion1/);
 assert.match(widget,/sm-chat-avatar-missing/);
 assert.match(widget,/addEventListener\('load'/);
 assert.match(widget,/sm-chat-avatar-loaded/);
 assert.match(css,/z-index:1000000!important/);
 assert.match(css,/sm-chat-avatar-fallback/);
 assert.match(css,/sm-chat-avatar-loaded img/);
 assert.match(css,/display:flex/);
 assert.match(html,/support-chat\.js\?v=/);
});


test('support assistant launcher restores the human avatar, opens on tap, and shows a readable greeting',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(widget.indexOf("const panel=root.querySelector('#shopmore-support-panel')")<widget.indexOf("launch.addEventListener('pointerdown'"),'launcher must be initialized before drag handlers');
 assert.match(widget,/pointerdown/);
 assert.match(widget,/pointermove/);
 assert.match(widget,/pointerup/);
 assert.match(widget,/const greetingMessages=\[/);
 assert.ok(widget.includes("Hi, I'm your ShopMore assistant."));
 assert.ok(widget.includes("Need order help? I'm here."));
 assert.match(widget,/shopmore_support_greeting_seen_v2/);
 assert.match(widget,/sessionStorage\.getItem\(greetingStorageKey\)/);
 assert.match(widget,/externalReferrer/);
 assert.match(widget,/showGreeting=!seen\|\|externalReferrer/);
 assert.match(widget,/if\(showGreeting\)sessionStorage\.setItem\(greetingStorageKey,'1'\)/);
 assert.match(widget,/else\{\s*greeting\.remove\(\)/);
 assert.ok(widget.includes("greeting.classList.add('is-hidden');window.setTimeout(()=>greeting.remove(),220)},6000);"));
 assert.match(css,/#shopmore-support-launch \.sm-chat-launch-avatar\{display:block!important/);
 assert.match(css,/sm-chat-launch-fallback\{display:none!important/);
 assert.match(css,/sm-chat-greeting/);
 assert.match(html,/support-chat\.js\?v=20270102-orb-motion1/);
 assert.match(html,/support-chat\.css\?v=20270102-orb-motion1/);
});

test('assistant profile avatar toggles the dashboard closed and supports Escape',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 assert.match(widget,/<button class="sm-chat-avatar" id="sm-chat-avatar-toggle"/);
 assert.match(widget,/aria-label="Close assistant dashboard"/);
 assert.match(widget,/sm-chat-avatar-toggle.*addEventListener\('click',closeAssistant\)/);
 assert.match(widget,/document\.addEventListener\('keydown'.*e\.key==='Escape'.*closeAssistant\(\)/);
});


test('iOS assistant panel overlays the fixed storefront header and bottom navigation',()=>{
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(css,/#shopmore-support-root\{[\s\S]*?z-index:10020!important/);
 assert.match(css,/#shopmore-support-panel,\s*#shopmore-support-panel\.is-open\{[\s\S]*?z-index:10021!important/);
 assert.match(css,/height:100vh!important;\s*height:100dvh!important/);
 assert.match(css,/env\(safe-area-inset-top,0px\)/);
 assert.match(css,/env\(safe-area-inset-bottom,0px\)/);
});


test('mobile assistant greeting stays beside the bottom-right launcher avatar', () => {
  const css = fs.readFileSync(path.join(root, 'support-chat.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(css, /\.sm-chat-greeting\{position:absolute;right:70px;bottom:8px;/);
  assert.match(css, /@media\(max-width:767px\)\{\.sm-chat-greeting\{right:58px;bottom:5px;/);
  assert.doesNotMatch(css, /position:fixed!important;top:calc\(env\(safe-area-inset-top,0px\) \+ 162px\)!important/);
  assert.match(html,/support-chat\.css\?v=\d+-[\w-]+/);
});


test('Android homepage assistant launcher and greeting fit narrow phone widths without horizontal overflow',()=>{
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(css.includes('Android WebView does not add a shopmore-android class'));
 assert.match(css, /@media \(max-width: 430px\)\{[\s\S]*?#shopmore-support-root\{[\s\S]*?display:block!important/);
 assert.match(css, /#shopmore-support-launch\{[\s\S]*?width:42px!important/);
 assert.ok(css.includes('max-width:min(154px,calc(100vw - 66px))!important'));
 assert.ok(css.includes('@media (max-width: 350px)'));
 assert.match(html,/support-chat\.css\?v=\d+-[\w-]+/);
});

test('iOS assistant panel remains viewport-fixed instead of being trapped by a transformed launcher root',()=>{
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const finalOverride=css.slice(css.lastIndexOf('/* iOS Safari: do not transform the fixed widget root.'));
 assert.match(finalOverride,/#shopmore-support-root\{[\s\S]*?-webkit-transform:none!important;[\s\S]*?transform:none!important;/);
 assert.match(css,/#shopmore-support-panel,#shopmore-support-panel\.is-open\{[\s\S]*?position:fixed!important/);
});


test('support chat is available across the storefront and can be opened from the customer inbox',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 assert.match(html,/data-open-support-chat/);
 assert.match(html,/Chat with support/);
 assert.match(widget,/root\.style\.setProperty\('display','block','important'\)/);
 assert.match(widget,/closest\('\[data-open-support-chat\]'\)/);
 assert.match(widget,/setInterval\(pollHistory,4000\)/);
 assert.match(widget,/dataset\.messageId/);
});

test('assistant composer uses a pulse photo picker instead of the old attachment text label',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(widget,/id="sm-chat-photo"[^>]*aria-label="Upload a photo"/);
 assert.ok(widget.includes('M3 12h3l2-6 4 12'));
 assert.match(widget,/sm-chat-photo.*addEventListener\('click',\(\)=>fileInput\.click\(\)\)/);
 assert.match(widget,/id="sm-chat-file" class="sm-chat-file-input" type="file"/);
 assert.doesNotMatch(widget,/class="sm-chat-attachment"/);
 assert.match(css,/\.sm-chat-photo svg/);
 assert.match(css,/\.sm-chat-file-input/);
});

test('human support handoff keeps customer replies in the admin queue instead of auto-answering',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 assert.match(chat,/conversation\.status==='pending_support'\|\|conversation\.assigned_admin_id/);
 assert.match(chat,/waitingForHuman:true/);
 assert.match(chat,/status:'pending_support'/);
});

test('assistant imports and uses the shared ShopMore product category mapper',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const mapper=require(path.join(root,'lib/suppliers/shopmore-categories'));
 assert.match(chat,/const \{ mapShopMoreCategory \} = require\('\.\.\/\.\.\/lib\/suppliers\/shopmore-categories'\)/);
 assert.equal(mapper.mapShopMoreCategory('Phones & Accessories','Android phone',''), 'Phones & Accessories');
 assert.equal(mapper.mapShopMoreCategory('Footwear','Men running shoes',''), 'Fashion');
 assert.equal(mapper.mapShopMoreCategory('Electronics','Wireless earbuds',''), 'Electronics');
});

test('ShopMore assistant searches the complete active storefront product catalogue',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 assert.match(chat,/const PRODUCT_PAGE_SIZE=500/);
 assert.match(chat,/Range:offset\+'-'\+\(offset\+PRODUCT_PAGE_SIZE-1\)/);
 assert.match(chat,/seller_id=is\.null/);
 assert.match(chat,/active=eq\.true/);
 assert.match(chat,/productCatalogCount:allProducts\.length/);
 assert.match(chat,/function rankProducts\(products,message\)/);
 assert.match(chat,/matchingProducts:aiProducts/);
 assert.doesNotMatch(chat,/products\?active=eq\.true&select=title,category,price,description,stock&order=created_at\.desc&limit=15/);
});


test('assistant renders live catalogue product recommendations as photo cards with working Add to cart actions',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.ok(chat.includes('image_url,images,stock&active=eq.true'));
 assert.ok(chat.includes('function buildProductCards(message, answer, products)'));
 assert.ok(chat.includes("type: 'shopmore_product'"));
 assert.ok(chat.includes('const productAttachments=buildProductCards(message,answer,context.products)'));
 assert.ok(widget.includes('function appendProductCard(messageEl,attachment)'));
 assert.ok(widget.includes("a&&a.type==='shopmore_product'&&a.product"));
 assert.ok(widget.includes('window.add(String(p.id),1,addButton)'));
 assert.ok(widget.includes('window.products.push'));
 assert.ok(widget.includes('<span>Add to cart</span>'));
 assert.ok(css.includes('.sm-chat-product-card{'));
 assert.ok(css.includes('.sm-chat-product-image img{'));
 assert.ok(css.includes('.sm-chat-product-add{'));
});

test('ShopMore assistant always exposes a store shortcut and preserves product cards in saved chat history',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(widget.includes('id="sm-chat-store" href="/shop"'));
 assert.ok(widget.includes('aria-label="Browse ShopMore store"'));
 assert.ok(widget.includes('m.created_at,m.attachments,m.id'));
 assert.ok(widget.includes('function addMessage(text,who,at,attachments,id)'));
 assert.ok(css.includes('.sm-chat-icon.sm-chat-store-link'));
 assert.ok(css.includes('@media(max-width:380px)'));
 assert.match(html,/support-chat\.js\?v=\d+-[\w-]+/);
 assert.match(html,/support-chat\.css\?v=\d+-[\w-]+/);
});

test('opening an assistant product closes the chat before storefront navigation',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 assert.ok(widget.includes("title.addEventListener('click',function(){closeAssistant(false)})"));
 assert.ok(widget.includes("view.addEventListener('click',function(){closeAssistant(false)})"));
 assert.ok(widget.includes("function closeAssistant(restoreFocus)"));
 assert.ok(widget.includes("if(restoreFocus!==false)launch.focus()"));
});


test('assistant shows a complete photo product card whenever its reply names a live catalogue product',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(chat,/answerText\.includes\(title\)/);
 assert.match(chat,/description:\s*String\(product\.description/);
 assert.match(chat,/image_url:\s*image/);
 assert.match(widget,/img\.src=safeImage/);
 assert.match(widget,/description\.className='sm-chat-product-description'/);
 assert.match(css,/\.sm-chat-product-image\{[\s\S]*?width:100%/);
 assert.match(css,/\.sm-chat-product-description\{/);
});


test('assistant automatically replaces stale conversations and retries the customer action',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(widget,/result\.r\.status===404/);
 assert.match(widget,/conversation not found/i);
 assert.match(widget,/localStorage\.removeItem\(KEY\)/);
 assert.match(widget,/perform\('start',\{name:'',subject:'Customer support'\},false\)/);
 assert.match(widget,/result=await perform\(action,data,true\)/);
 assert.match(widget,/if\(r\.status===404&&\/conversation not found\/i/);
 assert.match(widget,/await request\('history',\{\}\)/);
 assert.match(html,/support-chat\.js\?v=\d+-[\w-]+/);
 assert.match(html,/support-chat\.css\?v=\d+-[\w-]+/);
});


test('assistant launcher is draggable and stays inside the live device viewport',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.doesNotMatch(widget,/setPointerCapture/);
 assert.match(widget,/window\.addEventListener\('pointermove'/);
 assert.match(widget,/visualViewport/);
 assert.match(widget,/--sm-vv-width/);
 assert.match(widget,/--sm-vv-height/);
 assert.match(widget,/Math\.min\(maxLeft,Math\.max\(v\.left/);
 assert.match(widget,/Math\.min\(maxTop,Math\.max\(v\.top/);
 assert.match(widget,/orientationchange/);
 assert.match(css,/width:var\(--sm-vv-width,100vw\)!important/);
 assert.match(css,/height:var\(--sm-vv-height,100dvh\)!important/);
 assert.match(css,/@media\(min-width:768px\) and \(max-width:1100px\)/);
});


test('mobile form controls stay at a readable 16px across customer, login, admin and seller pages',()=>{
 const css=fs.readFileSync(path.join(root,'assets/mobile-native-inputs.css'),'utf8');
 assert.match(css,/@media \(max-width: 767px\)/);
 assert.match(css,/font-size: 16px !important/);
 assert.match(css,/textarea/);
 assert.match(css,/select/);
 assert.match(css,/contenteditable/);
 for(const file of ['index.html','admin.html','seller-dashboard.html','seller-messages.html','seller-settings.html','supplier-application.html','supplier-listings.html','supplier-orders.html','wholesale.html']){
  const html=fs.readFileSync(path.join(root,file),'utf8');
  assert.match(html,/mobile-native-inputs\.css/,file+' must load shared mobile input sizing');
 }
});

test('assistant drag position overrides fixed-corner phone CSS and remains clamped to viewport',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(widget,/root\.classList\.add\('is-dragged'\)/);
 assert.match(widget,/--sm-drag-left/);
 assert.match(widget,/--sm-drag-top/);
 assert.match(widget,/root\.classList\.contains\('is-dragged'\)/);
 assert.match(css,/#shopmore-support-root\.is-dragged\{[\s\S]*?left:var\(--sm-drag-left\)!important;[\s\S]*?right:auto!important;[\s\S]*?bottom:auto!important/);
});


test('touch scrolling over the assistant launcher does not move it; touch drag requires an intentional hold',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(widget,/canDrag:e\.pointerType!=='touch'/);
 assert.match(widget,/window\.setTimeout\(function\(\)[\s\S]*?dragState\.canDrag=true;[\s\S]*?\},260\)/);
 assert.match(widget,/If the finger moves before the hold threshold, treat it as page scrolling/);
 assert.match(widget,/Math\.abs\(dx\)\+Math\.abs\(dy\)>8/);
 assert.match(widget,/window\.clearTimeout\(dragHoldTimer\)/);
 assert.match(css,/#shopmore-support-launch\{[\s\S]*?touch-action:none!important/);
});


test('assistant displays readable Markdown formatting without raw heading and bold markers',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 assert.ok(widget.includes('function appendAssistantText(container,value)'));
 assert.ok(widget.includes("replace(/^#{1,6}\\s+/,'' )") || widget.includes("replace(/^#{1,6}\\s+/,'')"));
 assert.ok(widget.includes("document.createElement(heading?'strong'"));
 assert.ok(widget.includes('appendAssistantText(el,String(text||\'\'))'));
});

test('assistant product recommendations are shown once in product cards, not repeated in message text',()=>{
 const chat=require(path.join(root,'api/support/chat'));
 const cards=[{type:'shopmore_product',product:{title:'Xiaomi Redmi 14C 4GB+64GB'}},{type:'shopmore_product',product:{title:'Refurbished Apple iPhone 12'}}];
 const answer='Here are matching products:\n1. **Xiaomi Redmi 14C 4GB+64GB**\n2. **Refurbished Apple iPhone 12**\n\nTell me if you need another option.';
 assert.equal(chat.removeProductTitleLines(answer,cards),'Here are matching products:\n\nTell me if you need another option.');
 assert.equal(chat.removeProductTitleLines('1. **Xiaomi Redmi 14C 4GB+64GB**',cards),'Here are some matching products:');
});


test('Android assistant greeting keeps a readable horizontal bubble beside the launcher',()=>{
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const fix=css.slice(css.lastIndexOf('/* Android WebView can shrink the assistant greeting'));
 assert.match(fix,/\.sm-chat-greeting\{[\s\S]*?width:210px!important/);
 assert.match(fix,/min-width:150px!important/);
 assert.match(fix,/max-width:calc\(100vw - 100px\)!important/);
 assert.match(fix,/writing-mode:horizontal-tb!important/);
 assert.match(fix,/white-space:normal!important/);
 assert.match(fix,/width:210px!important/);
 assert.match(html,/support-chat\.css\?v=20270102-orb-motion1/);
});


test('assistant photo uploads show an in-composer preview and handle read/upload failures visibly',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(widget,/id="sm-chat-upload-preview" hidden aria-live="polite"/);
 assert.match(widget,/URL\.createObjectURL\(file\)/);
 assert.match(widget,/Selected image preview/);
 assert.match(widget,/Uploading image…/);
 assert.match(widget,/reader\.onerror=/);
 assert.match(widget,/Image upload failed/);
 assert.match(widget,/clearImagePreview\(\)/);
 assert.match(widget,/pendingImageFile=file/);
 assert.match(widget,/Ready to send · add a message if you like/);
 assert.match(widget,/if\(!value&&!pendingImageFile\)return/);
 assert.match(widget,/send\(value,\{attachments:\[j\.attachment\]\}\)/);
 assert.doesNotMatch(widget,/send\('I attached an image:/);
 assert.match(css,/\.sm-chat-upload-preview>img/);
 assert.match(css,/\.sm-chat-upload-status/);
});

test('ShopMore assistant uses the animated blue glass orb with reactive eyes, mouth, orbit ring and subtle head motion',()=>{
 const avatar=fs.readFileSync(path.join(root,'shopmore-assistant-avatar.svg'),'utf8');
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 assert.match(avatar,/<title[^>]*>ShopMore animated intelligent orb assistant<\/title>/);
 for(const id of ['orb','eyes','eyeL','eyeR','mouth','orbit','left-ear','right-ear'])assert.match(avatar,new RegExp('id="'+id+'"'));
 assert.match(avatar,/attributeName="transform"[\s\S]*?repeatCount="indefinite"/);
 assert.match(avatar,/attributeName="d"[\s\S]*?repeatCount="indefinite"/);
 assert.match(widget,/shopmore-assistant-avatar\.svg\?v=20270102-orb-motion1/);
 assert.match(css,/@keyframes sm-orb-float/);
 assert.match(css,/@keyframes sm-orb-aura/);
 assert.match(css,/@keyframes sm-orb-head-turn/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
