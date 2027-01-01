(function(){
'use strict';
if(document.getElementById('shopmore-support-root'))return;
const root=document.createElement('div');root.id='shopmore-support-root';
root.innerHTML=`<section id="shopmore-support-panel" role="dialog" aria-label="Kitty AI shopping assistant" aria-modal="false"><header class="sm-chat-head"><button class="sm-chat-avatar" id="sm-chat-avatar-toggle" type="button" title="Close assistant" aria-label="Close assistant dashboard"><img src="/shopmore-assistant-avatar.svg?v=20270102-orb-motion1" alt="ShopMore assistant avatar"><span class="sm-chat-avatar-fallback" aria-hidden="true">SM</span><span class="sm-chat-online-indicator" role="img" aria-label="Online"></span></button><div class="sm-chat-brand"><strong>Kitty</strong><small><i class="sm-chat-dot"></i> ✨ AI · ShopMore&#39;s shopping assistant</small></div><div class="sm-chat-head-actions"><button class="sm-chat-icon" type="button" id="sm-chat-new" title="New conversation" aria-label="New conversation">↻</button><a class="sm-chat-icon sm-chat-store-link" id="sm-chat-store" href="/shop" title="Browse ShopMore store" aria-label="Browse ShopMore store"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9h16l-1.2 11H5.2L4 9Z"/><path d="M3 9 5 4h14l2 5M9 9V7a3 3 0 0 1 6 0v2"/></svg></a><button class="sm-chat-icon" type="button" id="sm-chat-close" title="Close chat" aria-label="Close chat">×</button></div></header><nav class="sm-chat-tools"><button type="button" id="sm-chat-clear">Clear conversation</button><button type="button" id="sm-chat-whatsapp"><span class="sm-chat-whatsapp-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><path fill="#25D366" d="M16 2.7A13.1 13.1 0 0 0 4.7 22.4L3 29l6.8-1.8A13.2 13.2 0 1 0 16 2.7Z"/><path fill="#fff" d="M22.5 19.1c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.7.2-.2.3-.8 1.1-1 1.3-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6s-.7-1.8-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.3c.2.2 2.4 3.7 5.8 5.1.8.3 1.4.5 1.9.6.8.2 1.5.2 2.1.1.7-.1 2-.8 2.3-1.5.3-.7.3-1.3.2-1.5-.1-.2-.3-.3-.6-.5Z"/></svg></span>WhatsApp</button><button type="button" id="sm-chat-email">Email support</button><button type="button" id="sm-chat-human">Speak to a Human</button></nav><div class="sm-chat-messages" id="sm-chat-messages" aria-live="polite"></div><div class="sm-chat-composer"><form id="sm-chat-form"><div class="sm-chat-compose-row"><button class="sm-chat-photo" id="sm-chat-photo" type="button" aria-label="Upload a photo" title="Upload a photo"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 12h3l2-6 4 12 3-8 2 2h4"/></svg></button><textarea id="sm-chat-input" rows="1" placeholder="Type your message…" aria-label="Type your message"></textarea><button class="sm-chat-send" id="sm-chat-send" type="submit" aria-label="Send message">➤</button></div><div class="sm-chat-upload-preview" id="sm-chat-upload-preview" hidden aria-live="polite"></div><input id="sm-chat-file" class="sm-chat-file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose a photo"></form><div class="sm-chat-footnote">SHOPMORE support · Never share your card PIN or OTP</div></div></section><button id="shopmore-support-launch" type="button" aria-label="Open Kitty AI shopping assistant"><img class="sm-chat-launch-avatar" src="/shopmore-assistant-avatar.svg?v=20270102-orb-motion1" alt=""><span class="sm-chat-launch-fallback" aria-hidden="true">SM</span><span class="sm-chat-online-indicator" role="img" aria-label="Online"></span></button>`;
document.body.appendChild(root);
// Keep customer support available throughout the ShopMore storefront.
// The account inbox also opens this same conversation, so customers never
// have to leave ShopMore to contact the support team.
root.style.setProperty('display','block','important');
const greeting=document.createElement('div');greeting.className='sm-chat-greeting';greeting.setAttribute('role','status');const greetingMessages=[
 "Hi, I'm Kitty 😊 Welcome to ShopMore.",
 "I'm Kitty, your ShopMore shopping assistant. How can I help?",
 "Looking for something? Kitty is here to help.",
 "Hey! I'm Kitty 😊 What can I help you find today?",
 "Need order help? Ask Kitty.",
 "Ready to shop? Kitty is here to help."
];
const greetingStorageKey='shopmore_support_greeting_seen_v2';
let showGreeting=false;
try{
 const seen=sessionStorage.getItem(greetingStorageKey)==='1';
 const navigation=performance.getEntriesByType('navigation')[0];
 const navigationType=navigation&&navigation.type;
 let externalReferrer=false;
 if(document.referrer){
  try{externalReferrer=new URL(document.referrer).origin!==window.location.origin}catch(e){externalReferrer=true}
 }
 // Show on a fresh/direct entry or a return from another site, but not on
 // reloads or navigation between ShopMore pages in the same tab.
 showGreeting=!seen||externalReferrer||(!document.referrer&&navigationType==='navigate');
 if(showGreeting)sessionStorage.setItem(greetingStorageKey,'1');
}catch(e){showGreeting=true}
if(showGreeting){
 const greetingMessage=greetingMessages[Math.floor(Math.random()*greetingMessages.length)];
 greeting.textContent=greetingMessage;root.appendChild(greeting);
 window.setTimeout(()=>{greeting.classList.add('is-hidden');window.setTimeout(()=>greeting.remove(),220)},6000);
}else{
 greeting.remove();
}
const panel=root.querySelector('#shopmore-support-panel'),launch=root.querySelector('#shopmore-support-launch'),feed=root.querySelector('#sm-chat-messages'),input=root.querySelector('#sm-chat-input'),sendButton=root.querySelector('#sm-chat-send'),form=root.querySelector('#sm-chat-form'),fileInput=root.querySelector('#sm-chat-file');
const uploadPreview=root.querySelector('#sm-chat-upload-preview');
let selectedImagePreviewUrl='',pendingImageFile=null;
function clearImagePreview(){if(selectedImagePreviewUrl){URL.revokeObjectURL(selectedImagePreviewUrl);selectedImagePreviewUrl=''}pendingImageFile=null;uploadPreview.replaceChildren();uploadPreview.hidden=true;}
function showImagePreview(file){clearImagePreview();selectedImagePreviewUrl=URL.createObjectURL(file);const image=document.createElement('img');image.src=selectedImagePreviewUrl;image.alt='Selected image preview';const details=document.createElement('div');details.className='sm-chat-upload-details';const name=document.createElement('strong');name.textContent=file.name;const status=document.createElement('small');status.className='sm-chat-upload-status';status.textContent='Ready to send · add a message if you like';details.append(name,status);uploadPreview.append(image,details);uploadPreview.hidden=false;return status;}
let dragState=null,dragMoved=false,suppressLaunchClick=false,dragHoldTimer=null;
const viewport=()=>{const vv=window.visualViewport;return{left:vv?vv.offsetLeft:0,top:vv?vv.offsetTop:0,width:vv?vv.width:window.innerWidth,height:vv?vv.height:window.innerHeight}};
function syncAssistantViewport(){
 const v=viewport();
 root.style.setProperty('--sm-vv-width',Math.max(1,v.width)+'px');
 root.style.setProperty('--sm-vv-height',Math.max(1,v.height)+'px');
 root.style.setProperty('--sm-vv-top',v.top+'px');
 root.style.setProperty('--sm-vv-left',v.left+'px');
 if(root.classList.contains('is-dragged')){
  const maxLeft=v.left+Math.max(0,v.width-launch.offsetWidth);
  const maxTop=v.top+Math.max(0,v.height-launch.offsetHeight);
  const rect=root.getBoundingClientRect();
  root.style.setProperty('--sm-drag-left',Math.min(maxLeft,Math.max(v.left,rect.left))+'px');
  root.style.setProperty('--sm-drag-top',Math.min(maxTop,Math.max(v.top,rect.top))+'px');
 }
}
launch.addEventListener('pointerdown',function(e){
 if(e.button!==undefined&&e.button!==0)return;
 if(e.isPrimary===false)return;
 const rect=root.getBoundingClientRect();
 dragMoved=false;
 dragState={id:e.pointerId,startX:e.clientX,startY:e.clientY,left:rect.left,top:rect.top,canDrag:e.pointerType!=='touch'};
 if(e.pointerType==='touch'){
  // A normal finger swipe that starts over the assistant must scroll the page,
  // not pull the floating assistant along with it. Hold briefly to arm dragging.
  dragHoldTimer=window.setTimeout(function(){
   if(dragState&&dragState.id===e.pointerId)dragState.canDrag=true;
  },260);
 }
});
window.addEventListener('pointermove',function(e){
 if(!dragState||dragState.id!==e.pointerId)return;
 const dx=e.clientX-dragState.startX,dy=e.clientY-dragState.startY;
 if(!dragState.canDrag){
  // If the finger moves before the hold threshold, treat it as page scrolling.
  if(Math.abs(dx)+Math.abs(dy)>8){
   if(dragHoldTimer)window.clearTimeout(dragHoldTimer);
   dragHoldTimer=null;dragState=null;
  }
  return;
 }
 if(Math.abs(dx)+Math.abs(dy)>6)dragMoved=true;
 if(!dragMoved)return;
 if(e.cancelable)e.preventDefault();
 const v=viewport(),maxLeft=v.left+Math.max(0,v.width-launch.offsetWidth),maxTop=v.top+Math.max(0,v.height-launch.offsetHeight);
 const left=Math.min(maxLeft,Math.max(v.left,dragState.left+dx));
 const top=Math.min(maxTop,Math.max(v.top,dragState.top+dy));
 // Override the phone layout's fixed-corner coordinates only after an intentional drag.
 root.classList.add('is-dragged');
 root.style.setProperty('--sm-drag-left',left+'px');
 root.style.setProperty('--sm-drag-top',top+'px');
 panel.style.right='auto';panel.style.left='0';
},{passive:false});
function finishDrag(e){
 if(!dragState||dragState.id!==e.pointerId)return;
 if(dragHoldTimer)window.clearTimeout(dragHoldTimer);
 dragHoldTimer=null;
 if(dragMoved){suppressLaunchClick=true;window.setTimeout(()=>{suppressLaunchClick=false},250)}
 dragState=null;
}
window.addEventListener('pointerup',finishDrag);
window.addEventListener('pointercancel',finishDrag);
window.addEventListener('resize',syncAssistantViewport,{passive:true});
window.addEventListener('orientationchange',syncAssistantViewport,{passive:true});
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',syncAssistantViewport,{passive:true});
 window.visualViewport.addEventListener('scroll',syncAssistantViewport,{passive:true});
}
syncAssistantViewport();
launch.addEventListener('click',function(e){if(suppressLaunchClick){e.preventDefault();e.stopImmediatePropagation()}},true);
root.querySelectorAll('.sm-chat-avatar img,#shopmore-support-launch img').forEach(function(img){var holder=img.parentElement;function loaded(){if(holder){holder.classList.add('sm-chat-avatar-loaded');holder.classList.remove('sm-chat-avatar-missing')}}function missing(){if(holder){holder.classList.remove('sm-chat-avatar-loaded');holder.classList.add('sm-chat-avatar-missing')}}img.addEventListener('load',loaded);img.addEventListener('error',missing);if(img.complete){if(img.naturalWidth>0)loaded();else missing()}});
const KEY='shopmore_support_v1';
let state={id:'',guestToken:'',busy:false,settings:{},faqs:[],pendingOrder:false,orderNumber:'',phone:'',humanMode:false};
let pollTimer=null;
const seenMessageIds=new Set();
function esc(v){return String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function appendAssistantText(container,value){
 const lines=String(value||'').replace(/\r/g,'').split('\n');
 lines.forEach(function(raw){
  const line=raw.trim();
  if(!line){const spacer=document.createElement('span');spacer.className='sm-chat-text-break';spacer.setAttribute('aria-hidden','true');container.appendChild(spacer);return}
  const heading=/^#{1,6}\s+/.test(line),item=/^(?:[-*+]\s+|\d+[.)]\s+)/.test(line);
  const content=line.replace(/^#{1,6}\s+/,'').replace(/^(?:[-*+]\s+|\d+[.)]\s+)/,'');
  const block=document.createElement(heading?'strong':item?'div':'p');
  if(item){block.className='sm-chat-text-list-item';const marker=document.createElement('span');marker.className='sm-chat-text-list-marker';marker.textContent=/^\d/.test(line)?line.match(/^\d+/)[0]+'.':'•';block.appendChild(marker)}
  content.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|\x60[^\x60]+\x60)/g).forEach(function(part){
   if(!part)return;let node;
   if((part.startsWith('**')&&part.endsWith('**'))||(part.startsWith('__')&&part.endsWith('__'))){node=document.createElement('strong');node.textContent=part.slice(2,-2)}
   else if((part.startsWith('*')&&part.endsWith('*'))||(part.startsWith('_')&&part.endsWith('_'))){node=document.createElement('em');node.textContent=part.slice(1,-1)}
   else if(part.startsWith('\x60')&&part.endsWith('\x60')){node=document.createElement('code');node.textContent=part.slice(1,-1)}
   else node=document.createTextNode(part.replace(/\\([\\*_#])/g,'$1'));
   block.appendChild(node);
  });
  container.appendChild(block);
 });
}function time(v){return new Date(v||Date.now()).toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit'})}
function appendProductCard(messageEl,attachment){
 const p=attachment&&attachment.product;if(!p||!p.id||!p.title)return;
 const card=document.createElement('article');card.className='sm-chat-product-card';
 const imageWrap=document.createElement('div');imageWrap.className='sm-chat-product-image';
 const imageUrl=String(p.image_url||'');
 const safeImage=/^https:\/\//i.test(imageUrl)?imageUrl:'';
 const fallback=document.createElement('span');fallback.textContent='🛍';fallback.setAttribute('aria-hidden','true');fallback.hidden=!!safeImage;
 if(safeImage){const img=document.createElement('img');img.src=safeImage;img.alt=String(p.title)+' product photo';img.loading='eager';img.decoding='async';img.addEventListener('error',function(){img.remove();imageWrap.classList.add('is-empty');fallback.hidden=false},{once:true});imageWrap.appendChild(img)}else imageWrap.classList.add('is-empty');
 imageWrap.appendChild(fallback);
 const content=document.createElement('div');content.className='sm-chat-product-content';
 const title=document.createElement('a');title.className='sm-chat-product-title';title.href='/product/'+encodeURIComponent(String(p.slug||''));title.textContent=String(p.title);title.addEventListener('click',function(){closeAssistant(false)});content.appendChild(title);
 if(p.description){const description=document.createElement('p');description.className='sm-chat-product-description';description.textContent=String(p.description);content.appendChild(description)}
 const priceRow=document.createElement('div');priceRow.className='sm-chat-product-price-row';
 const price=document.createElement('strong');price.textContent=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(p.price)||0);priceRow.appendChild(price);
 const oldPrice=Number(p.old_price)||0;if(oldPrice>Number(p.price||0)){const old=document.createElement('del');old.textContent=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(oldPrice);priceRow.appendChild(old)}
 content.appendChild(priceRow);
 const stock=document.createElement('span');stock.className='sm-chat-product-stock';stock.textContent=Number(p.stock)>0?Number(p.stock).toLocaleString('en-NG')+' in stock':'Check availability';content.appendChild(stock);
 const actions=document.createElement('div');actions.className='sm-chat-product-actions';
 const view=document.createElement('a');view.className='sm-chat-product-view';view.href='/product/'+encodeURIComponent(String(p.slug||''));view.textContent='View full product';view.addEventListener('click',function(){closeAssistant(false)});actions.appendChild(view);
 const addButton=document.createElement('button');addButton.type='button';addButton.className='sm-chat-product-add';addButton.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 4h2l2 11h12l2-8H6"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span>Add to cart</span>';
 addButton.addEventListener('click',function(){
  if(typeof window.add!=='function'){window.location.href=view.href;return}
  if(typeof window.P==='function'&&!window.P(String(p.id))&&Array.isArray(window.products)){
   window.products.push({id:String(p.id),slug:String(p.slug||''),title:String(p.title||''),category:String(p.category||''),price:Number(p.price)||0,old_price:Number(p.old_price)||0,oldPrice:Number(p.old_price)||0,stock:Number(p.stock)||0,image:safeImage,images:safeImage?[safeImage]:[],options:[],colors:[],variants:[]});
  }
  window.add(String(p.id),1,addButton);
 });
 actions.appendChild(addButton);card.appendChild(imageWrap);card.appendChild(content);card.appendChild(actions);messageEl.appendChild(card);
}
function addMessage(text,who,at,attachments,id){
 if(id&&seenMessageIds.has(id))return null;
 const el=document.createElement('div');el.className='sm-chat-msg '+(who==='user'?'user':who==='admin'?'bot admin':'bot');
 if(id){el.dataset.messageId=id;seenMessageIds.add(id)}
 appendAssistantText(el,String(text||''));
 (attachments||[]).forEach(a=>{
  if(a&&a.type==='shopmore_product'&&a.product){el.classList.add('has-product-cards');appendProductCard(el,a)}
  else if(a&&/^https:\/\//i.test(String(a.url||''))){const img=document.createElement('img');img.src=a.url;img.alt=String(a.name||'Customer attachment');img.loading='lazy';img.style='display:block;max-width:190px;max-height:150px;object-fit:contain;border-radius:9px;margin-top:7px';el.appendChild(img)}
 });
 const stamp=document.createElement('time');stamp.textContent=time(at);el.appendChild(stamp);feed.appendChild(el);feed.scrollTop=feed.scrollHeight;return el;
}
function options(items){const wrap=document.createElement('div');wrap.className='sm-chat-options';items.forEach(label=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>choose(label));wrap.appendChild(b)});feed.appendChild(wrap);feed.scrollTop=feed.scrollHeight}
function typing(on){let el=feed.querySelector('.sm-chat-typing');if(on&&!el){el=document.createElement('div');el.className='sm-chat-typing';el.innerHTML='Kitty is thinking <span>•</span><span>•</span><span>•</span>';feed.appendChild(el);const stages=['Kitty is thinking','Kitty is working through your request','Kitty is preparing your answer'];let stage=0;el._kittyTimer=setInterval(()=>{if(!el.isConnected){clearInterval(el._kittyTimer);return}stage=(stage+1)%stages.length;el.firstChild.nodeValue=stages[stage]+' ';},1800)}if(!on&&el){if(el._kittyTimer)clearInterval(el._kittyTimer);el.remove()}feed.scrollTop=feed.scrollHeight}
async function token(){try{if(window.sb&&window.sb.auth){const x=await window.sb.auth.getSession();return x.data.session?.access_token||''}}catch(e){}return ''}
async function request(action,data){
 async function perform(requestAction,requestData,useCurrentConversation){
  const t=await token(),headers={'Content-Type':'application/json'};
  if(t)headers.Authorization='Bearer '+t;
  const r=await fetch('/api/support/chat',{method:'POST',headers,body:JSON.stringify({...requestData,action:requestAction,conversationId:useCurrentConversation?state.id:'',guestToken:useCurrentConversation?state.guestToken:''})});
  const j=await r.json().catch(()=>({}));
  return {r,j};
 }
 let result=await perform(action,data,true);
 if(!result.r.ok&&result.r.status===404&&action!=='start'&&action!=='resume'&&action!=='clear'&&action!=='cleanup_unattached'&&!(data&&Array.isArray(data.attachments)&&data.attachments.length)&&/conversation not found/i.test(String(result.j.error||''))){
  // A deleted, expired, or account-mismatched thread must never poison later messages.
  state.id='';state.guestToken='';
  try{localStorage.removeItem(KEY)}catch(e){}
  const created=await perform('start',{name:'',subject:'Customer support'},false);
  if(!created.r.ok)throw new Error(created.j.error||'Could not start a new support conversation');
  state.id=created.j.conversationId||'';
  state.guestToken=created.j.guestToken||'';
  if(!state.id)throw new Error('Could not start a new support conversation');
  persist();
  result=await perform(action,data,true);
 }
 if(!result.r.ok)throw new Error(result.j.error||'Support chat is temporarily unavailable');
 return result.j;
}
function persist(){try{localStorage.setItem(KEY,JSON.stringify({id:state.id,guestToken:state.guestToken}))}catch(e){}}
async function start(fresh){if(fresh){state.id='';state.guestToken='';state.orderNumber='';state.phone='';state.pendingOrder=false;seenMessageIds.clear();try{localStorage.removeItem(KEY)}catch(e){}feed.replaceChildren()}
 if(!state.id){
  if(!fresh){const resumed=await request('resume',{});if(resumed.conversationId){state.id=resumed.conversationId;persist();(resumed.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'assistant',m.created_at,m.attachments,m.id));if(!(resumed.messages||[]).length)addMessage('Hello! 👋 Welcome to SHOPMORE. What can I help you with today?','assistant');return}}
  const data=await request('start',{name:'',subject:'Customer support'});state.id=data.conversationId;state.guestToken=data.guestToken||'';persist();(data.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'assistant',m.created_at,m.attachments,m.id));addMessage('Are you contacting us regarding an existing order?','assistant');options(['YES','NO']);return
 }
 const data=await request('history',{});feed.replaceChildren();(data.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'assistant',m.created_at,m.attachments,m.id));if(!data.messages?.length)addMessage('Hello! 👋 Welcome to SHOPMORE. What can I help you with today?','assistant');
}
async function pollHistory(){if(!state.id||!panel.classList.contains('is-open')||state.busy)return;try{const data=await request('history',{});(data.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'assistant',m.created_at,m.attachments,m.id));}catch(e){}}
function beginPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=setInterval(pollHistory,4000)}
async function loadConfig(){try{const r=await fetch('/api/support/config',{cache:'no-store'});if(!r.ok)return;const j=await r.json();state.settings=j.settings||{};state.faqs=j.faqs||[];const wa=String(state.settings.whatsapp_number||'').replace(/[^0-9]/g,'');const button=root.querySelector('#sm-chat-whatsapp');if(wa){button.disabled=false;button.onclick=()=>window.open('https://wa.me/'+wa,'_blank','noopener')}else{button.disabled=true;button.title='WhatsApp support number has not been configured yet'}const email=String(state.settings.support_email||'').trim(),emailButton=root.querySelector('#sm-chat-email');if(emailButton){if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){emailButton.disabled=false;emailButton.onclick=()=>{window.location.href='mailto:'+email}}else{emailButton.disabled=true;emailButton.title='Support email has not been configured yet'}}}catch(e){}}
async function cleanupUploadedAttachments(attachments){
 if(!state.id||!Array.isArray(attachments)||!attachments.length)return;
 try{await request('cleanup_unattached',{attachments})}catch(e){console.warn('ShopMore could not clean up an unlinked support upload:',e)}
}
async function send(text,extra){if(state.busy)return false;const message=String(text??input.value).trim();if(!message&&!extra?.attachments?.length)return false;state.busy=true;sendButton.disabled=true;input.disabled=true;addMessage(message||'Attachment', 'user',null,extra?.attachments);input.value='';typing(true);
 try{const result=await request('send',{message,orderNumber:extra?.orderNumber||state.orderNumber||'',phone:extra?.phone||state.phone||'',attachments:extra?.attachments||[]});typing(false);(result.messages||[]).forEach(m=>{if(m.sender_type==='customer'){const optimistic=feed.querySelector('.sm-chat-msg.user:not([data-message-id])');if(optimistic)optimistic.remove()}addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'assistant',m.created_at,m.attachments,m.id)});return true;}
 catch(e){typing(false);const optimistic=feed.querySelector('.sm-chat-msg.user:not([data-message-id])');if(optimistic)optimistic.remove();await cleanupUploadedAttachments(extra?.attachments||[]);addMessage(e.message,'assistant');return false}
 finally{state.busy=false;sendButton.disabled=false;input.disabled=false;input.focus()}
}
async function choose(label){
 if(label==='YES'){addMessage(label,'user');addMessage('What do you need help with?','assistant');options(['Track my order','My order hasn’t arrived','I received the wrong item','My item is damaged','Cancel my order','Request a refund','Other order issue','Speak to a Human']);return}
 if(label==='NO'){addMessage(label,'user');addMessage('How can we help you today?','assistant');options(['Product information','Payment problems','Delivery information','Returns and refunds','How to place an order','Account problems','Speak to customer support']);return}
 if(/track my order|hasn’t arrived|wrong item|damaged|cancel my order|refund|other order issue/i.test(label)){addMessage(label,'user');addMessage('Enter your order number or tracking code. Guests must also verify with the phone number used at checkout.','assistant');await orderForm(label);return}
 if(/speak to (a )?human|speak to customer support/i.test(label)){humanForm();return}
 await send(label);
}
function humanForm(){state.humanMode=true;const box=document.createElement('form');box.className='sm-chat-form';box.innerHTML='<input name="name" required maxlength="120" placeholder="Your name"><input name="orderNumber" maxlength="120" placeholder="Order number (if related to an order)"><textarea name="issue" required rows="3" placeholder="Tell us what happened"></textarea><button type="submit">Send to human support</button>';box.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(box),name=String(f.get('name')||''),orderNumber=String(f.get('orderNumber')||''),issue=String(f.get('issue')||'');box.remove();typing(true);try{const result=await request('escalate',{name,orderNumber,message:'Customer name: '+name+'\\nOrder: '+(orderNumber||'Not provided')+'\\nIssue: '+issue});typing(false);await pollHistory();addMessage(result.message||'Your request has been sent to our support team.','assistant');if(result.queueUpdatePending)addMessage('Your request was saved, but the support queue could not be refreshed automatically. Please contact support again if no one responds shortly.','assistant')}catch(err){typing(false);addMessage(err.message,'assistant')}});feed.appendChild(box);feed.scrollTop=feed.scrollHeight}
async function orderForm(issueLabel){state.pendingOrder=true;const accessToken=await token(),guest=!accessToken;const box=document.createElement('form');box.className='sm-chat-form';box.innerHTML='<input name="orderNumber" required maxlength="120" placeholder="Order number or tracking code"><input name="phone" inputmode="tel" maxlength="40" placeholder="Checkout phone number" '+(guest?'required':'')+'><textarea name="issue" rows="2" placeholder="Add details about the issue (optional for tracking)"></textarea><button type="submit">Continue securely</button>';box.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(box);box.remove();state.pendingOrder=false;state.orderNumber=String(f.get('orderNumber')||'');state.phone=String(f.get('phone')||'');const details=String(f.get('issue')||'').trim();await send((issueLabel||'Order support')+(details?' — '+details:''),{orderNumber:state.orderNumber,phone:state.phone})});feed.appendChild(box);feed.scrollTop=feed.scrollHeight}
async function submitMessage(){
 let value=input.value.trim();
 if(state.pendingOrder){if(!value)return;input.value='';await send(value);state.pendingOrder=false;input.placeholder='Type your message…';return}
 if(!value&&!pendingImageFile)return;
 if(!pendingImageFile){await send(value);return}
 const file=pendingImageFile,previewStatus=uploadPreview.querySelector('.sm-chat-upload-status');
 if(previewStatus)previewStatus.textContent='Uploading image…';
 if(!state.id){try{await start(false)}catch(e){typing(false);addMessage(e.message,'assistant');return}}
 const reader=new FileReader();
 reader.onerror=function(){typing(false);if(previewStatus)previewStatus.textContent='Could not read image. Please choose it again.';addMessage('ShopMore could not read that image. Please choose it again.','assistant')};
 reader.onload=async()=>{
  typing(true);
  try{
   const t=await token(),headers={'Content-Type':'application/json'};
   if(t)headers.Authorization='Bearer '+t;
   let uploadPayload={conversationId:state.id,guestToken:state.guestToken,name:file.name,type:file.type,data:reader.result};
   let r=await fetch('/api/support/attachment',{method:'POST',headers,body:JSON.stringify(uploadPayload)});
   let j=await r.json().catch(()=>({}));
   if(r.status===404&&/conversation not found/i.test(String(j.error||''))){
    await request('history',{});
    uploadPayload={...uploadPayload,conversationId:state.id,guestToken:state.guestToken};
    r=await fetch('/api/support/attachment',{method:'POST',headers,body:JSON.stringify(uploadPayload)});
    j=await r.json().catch(()=>({}));
   }
   if(!r.ok)throw new Error(j.error||'Image upload failed. Please try again.');
   typing(false);
   const sent=await send(value,{attachments:[j.attachment]});
   if(sent)clearImagePreview();
   else if(previewStatus)previewStatus.textContent='Could not send. Please try again.';
  }catch(e){typing(false);if(previewStatus)previewStatus.textContent='Upload failed. Please try again.';addMessage(e.message||'Image upload failed. Please try again.','assistant')}
  finally{fileInput.value=''}
 };
 reader.readAsDataURL(file);
}
form.addEventListener('submit',e=>{e.preventDefault();submitMessage()});
root.querySelector('#sm-chat-photo').addEventListener('click',()=>fileInput.click());
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submitMessage()}});
fileInput.addEventListener('change',()=>{
 const file=fileInput.files?.[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)){addMessage('Please choose a JPG, PNG or WEBP image.','assistant');fileInput.value='';return}
 if(file.size>3*1024*1024){addMessage('Please choose an image smaller than 3 MB.','assistant');fileInput.value='';return}
 showImagePreview(file);
 pendingImageFile=file;
});
async function openAssistant(){panel.classList.add('is-open');launch.hidden=true;input.focus();if(!state.id){try{const saved=JSON.parse(localStorage.getItem(KEY)||'{}');state.id=saved.id||'';state.guestToken=saved.guestToken||'';await start(false)}catch(e){addMessage(e.message,'assistant')}}beginPolling()}
launch.addEventListener('click',openAssistant);
document.addEventListener('click',function(e){const trigger=e.target&&e.target.closest?e.target.closest('[data-open-support-chat]'):null;if(!trigger)return;e.preventDefault();openAssistant()});
function closeAssistant(restoreFocus){panel.classList.remove('is-open');if(pollTimer){clearInterval(pollTimer);pollTimer=null}launch.hidden=false;if(restoreFocus!==false)launch.focus()}
root.querySelector('#sm-chat-close').addEventListener('click',closeAssistant);
root.querySelector('#sm-chat-avatar-toggle').addEventListener('click',closeAssistant);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('is-open'))closeAssistant()});
root.querySelector('#sm-chat-new').addEventListener('click',async()=>{try{await start(true)}catch(e){addMessage(e.message,'assistant')}});
root.querySelector('#sm-chat-clear').addEventListener('click',async()=>{if(!confirm('Permanently clear this conversation?'))return;try{if(state.id)await request('clear',{});await start(true)}catch(e){addMessage(e.message,'assistant')}});
root.querySelector('#sm-chat-human').addEventListener('click',humanForm);
loadConfig();
})();