const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');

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
 const config=fs.readFileSync(path.join(root,'.circleci/config.yml'),'utf8');
 assert.match(html,/support-chat\.css/);
 assert.match(html,/support-chat\.js/);
 assert.match(build,/support-chat\.js/);
 assert.match(build,/support-chat\.css/);
 assert.match(config,/node --check support-chat\.js/);
});


test('ShopMore assistant avatar is shipped, cache-busted, and has a visible fallback',()=>{
 const fs=require('node:fs');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const build=fs.readFileSync(path.join(root,'scripts/build-cloudflare.js'),'utf8');
 assert.ok(fs.existsSync(path.join(root,'shopmore-assistant-avatar.svg')),'assistant avatar image must exist');
 assert.match(build,/shopmore-assistant-avatar\.jpg/);
 assert.match(widget,/shopmore-assistant-avatar\.svg\?v=20261109-human1/);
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
 assert.match(html,/support-chat\.js\?v=20261206-kingzarry-messenger2/);
 assert.match(html,/support-chat\.css\?v=20261206-kingzarry-messenger2/);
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
  assert.ok(html.includes('support-chat.css?v=20261206-kingzarry-messenger2'));
});


test('iOS assistant panel remains viewport-fixed instead of being trapped by a transformed launcher root',()=>{
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const finalOverride=css.slice(css.lastIndexOf('/* iOS Safari: do not transform the fixed widget root.'));
 assert.match(finalOverride,/#shopmore-support-root\{[\s\S]*?-webkit-transform:none!important;[\s\S]*?transform:none!important;/);
 assert.match(css,/#shopmore-support-panel,#shopmore-support-panel\.is-open\{[\s\S]*?position:fixed!important/);
});


test('King Zarry Messenger offers direct human chat, live presence, and rich media across storefront routes',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const css=fs.readFileSync(path.join(root,'support-chat.css'),'utf8');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(widget,/KING ZARRY/);
 assert.match(widget,/Chat with King Zarry/);
 assert.match(widget,/function startHumanChat\(\)/);
 assert.match(widget,/function syncHumanMessages\(\)/);
 assert.match(widget,/setInterval\(loadConfig,30000\)/);
 assert.match(widget,/video\/mp4/);
 assert.match(widget,/audio\/mpeg/);
 assert.match(widget,/root\.style\.setProperty\('display','block','important'\)/);
 assert.match(css,/sm-chat-msg\.admin/);
 assert.match(css,/sm-chat-attachment-preview/);
 assert.ok(css.includes('.sm-chat-online-indicator.is-offline'));
 assert.match(html,/support-chat\.js\?v=20261206-kingzarry-messenger2/);
});

test('Messenger backend supports admin presence, direct replies, and private rich-media uploads',()=>{
 const chat=fs.readFileSync(path.join(root,'api/support/chat.js'),'utf8');
 const upload=fs.readFileSync(path.join(root,'api/support/attachment.js'),'utf8');
 const admin=fs.readFileSync(path.join(root,'api/admin/support.js'),'utf8');
 const config=fs.readFileSync(path.join(root,'api/support/config.js'),'utf8');
 const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261206110000_shopmore_messenger_presence_and_media.sql'),'utf8');
 const adminHtml=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 assert.match(chat,/body\.mode==='human'/);
 assert.match(chat,/status:'pending_support'/);
 assert.match(upload,/requireAdmin\(req,res\)/);
 assert.match(upload,/video\/mp4/);
 assert.match(admin,/b\.kind==='presence'/);
 assert.match(admin,/attachments\}\)/);
 assert.match(config,/admin_online/);
 assert.ok(config.includes('Date.now()-lastSeen'));
 assert.ok(adminHtml.includes('setInterval(pollSupportConversation,4500)'));
 assert.match(migration,/admin_online boolean not null default false/);
 assert.match(migration,/video\/mp4/);
 assert.match(adminHtml,/name="files" type="file"/);
 assert.match(adminHtml,/uploadSupportAttachment|api\/support\/attachment/);
});


test('Messenger mode persists after refresh and admin sees new customer messages without manual refresh',()=>{
 const widget=fs.readFileSync(path.join(root,'support-chat.js'),'utf8');
 const config=fs.readFileSync(path.join(root,'api/support/config.js'),'utf8');
 const adminHtml=fs.readFileSync(path.join(root,'admin.html'),'utf8');
 assert.ok(widget.includes('humanMode:state.humanMode'));
 assert.ok(widget.includes('state.humanMode=!!saved.humanMode'));
 assert.ok(config.includes('Date.now()-lastSeen'));
 assert.ok(adminHtml.includes('setInterval(pollSupportConversation,4500)'));
});
