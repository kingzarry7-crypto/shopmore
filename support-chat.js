(function(){
'use strict';
if(document.getElementById('shopmore-support-root'))return;
const root=document.createElement('div');root.id='shopmore-support-root';
root.innerHTML=`<section id="shopmore-support-panel" role="dialog" aria-label="ShopMore customer support" aria-modal="false"><header class="sm-chat-head"><button class="sm-chat-avatar" id="sm-chat-avatar-toggle" type="button" title="Close assistant" aria-label="Close assistant dashboard"><img src="/shopmore-assistant-avatar.svg?v=20261109-human1" alt="ShopMore assistant avatar"><span class="sm-chat-avatar-fallback" aria-hidden="true">SM</span><span class="sm-chat-online-indicator" role="img" aria-label="Online"></span></button><div class="sm-chat-brand"><strong>KING ZARRY</strong><small><i class="sm-chat-dot"></i><span id="sm-chat-presence">Offline · Chat with me</span></small></div><div class="sm-chat-head-actions"><button class="sm-chat-icon" type="button" id="sm-chat-new" title="New conversation" aria-label="New conversation">↻</button><button class="sm-chat-icon" type="button" id="sm-chat-close" title="Close chat" aria-label="Close chat">×</button></div></header><nav class="sm-chat-tools"><button type="button" id="sm-chat-clear">Clear conversation</button><button type="button" id="sm-chat-whatsapp"><span class="sm-chat-whatsapp-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M20.2 11.8a8.2 8.2 0 0 1-12.1 7.1L3 20l1.2-4.8A8.2 8.2 0 1 1 20.2 11.8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.2 7.8c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4-.1.6l-.6.7c-.2.2-.2.4 0 .6.5.9 1.2 1.6 2.1 2.1.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.3.1.4.3.4.5 0 .4-.2 1-.6 1.3-.4.4-1 .6-1.6.5-1.1-.2-2.5-.9-3.8-2.1-1.1-1.1-1.9-2.5-2.1-3.6-.1-.8.2-1.5.6-2Z" fill="currentColor"/></svg></span>WhatsApp</button><button type="button" id="sm-chat-email">Email support</button><button type="button" id="sm-chat-human">Chat with King Zarry</button></nav><div class="sm-chat-messages" id="sm-chat-messages" aria-live="polite"></div><div class="sm-chat-composer"><form id="sm-chat-form"><div class="sm-chat-compose-row"><textarea id="sm-chat-input" rows="1" placeholder="Type your message…" aria-label="Type your message"></textarea><button class="sm-chat-send" id="sm-chat-send" type="submit" aria-label="Send message">➤</button></div><label class="sm-chat-attachment">Attach photos, videos, audio or files <input id="sm-chat-file" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/webm,application/pdf" multiple></label></form><div class="sm-chat-footnote">SHOPMORE support · Never share your card PIN or OTP</div></div></section><button id="shopmore-support-launch" type="button" aria-label="Open SHOPMORE customer support"><img class="sm-chat-launch-avatar" src="/shopmore-assistant-avatar.svg?v=20261109-human1" alt=""><span class="sm-chat-launch-fallback" aria-hidden="true">SM</span><span class="sm-chat-online-indicator" role="img" aria-label="Online"></span></button>`;
document.body.appendChild(root);
// The assistant is a homepage feature only. The storefront is an SPA, so
// re-check after route renders and browser back/forward navigation.
root.style.setProperty('display','none','important');
function syncAssistantHomepageVisibility(){root.style.setProperty('display','block','important');}
window.addEventListener('hashchange',syncAssistantHomepageVisibility);
window.addEventListener('popstate',syncAssistantHomepageVisibility);
const assistantRouteObserver=new MutationObserver(syncAssistantHomepageVisibility);
assistantRouteObserver.observe(document.body,{childList:true,subtree:true});
syncAssistantHomepageVisibility();
const greeting=document.createElement('div');greeting.className='sm-chat-greeting';greeting.setAttribute('role','status');const greetingMessages=[
 "Hi, I'm your ShopMore assistant.",
 "Need help? I'm here.",
 "Looking for something? Ask me.",
 "Hi! What can I help you find.",
 "Need order help? I'm here.",
 "Ready to shop? I'm here to help."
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
let dragState=null,dragMoved=false,suppressLaunchClick=false;
launch.addEventListener('pointerdown',function(e){
 if(e.button!==undefined&&e.button!==0)return;
 dragMoved=false;
 const rect=root.getBoundingClientRect();
 dragState={id:e.pointerId,startX:e.clientX,startY:e.clientY,left:rect.left,top:rect.top};
});
window.addEventListener('pointermove',function(e){
 if(!dragState||dragState.id!==e.pointerId)return;
 const dx=e.clientX-dragState.startX,dy=e.clientY-dragState.startY;
 if(Math.abs(dx)+Math.abs(dy)>6)dragMoved=true;
 if(!dragMoved)return;
 if(e.cancelable)e.preventDefault();
 const maxLeft=Math.max(0,window.innerWidth-root.offsetWidth);
 const maxTop=Math.max(0,window.innerHeight-launch.offsetHeight);
 const left=Math.min(maxLeft,Math.max(0,dragState.left+dx));
 const top=Math.min(maxTop,Math.max(0,dragState.top+dy));
 root.style.left=left+'px';root.style.top=top+'px';root.style.right='auto';root.style.bottom='auto';
 panel.style.right='auto';panel.style.left='0';
},{passive:false});
function finishDrag(e){
 if(!dragState||dragState.id!==e.pointerId)return;
 if(dragMoved){suppressLaunchClick=true;window.setTimeout(()=>{suppressLaunchClick=false},250)}
 dragState=null;
}
window.addEventListener('pointerup',finishDrag);
window.addEventListener('pointercancel',finishDrag);
launch.addEventListener('click',function(e){if(suppressLaunchClick){e.preventDefault();e.stopImmediatePropagation()}},true);
root.querySelectorAll('.sm-chat-avatar img,#shopmore-support-launch img').forEach(function(img){var holder=img.parentElement;function loaded(){if(holder){holder.classList.add('sm-chat-avatar-loaded');holder.classList.remove('sm-chat-avatar-missing')}}function missing(){if(holder){holder.classList.remove('sm-chat-avatar-loaded');holder.classList.add('sm-chat-avatar-missing')}}img.addEventListener('load',loaded);img.addEventListener('error',missing);if(img.complete){if(img.naturalWidth>0)loaded();else missing()}});
const KEY='shopmore_support_v1';
let state={id:'',guestToken:'',busy:false,settings:{},faqs:[],pendingOrder:false,orderNumber:'',phone:'',humanMode:false};let seenMessageIds=new Set(),presenceTimer=null,messageTimer=null;
function esc(v){return String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function time(v){return new Date(v||Date.now()).toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit'})}
function addMessage(text,who,at,attachments,id){if(id&&seenMessageIds.has(id))return null;const el=document.createElement('div');el.className='sm-chat-msg '+(who==='user'?'user':who==='admin'?'admin':'bot');if(id){el.dataset.messageId=id;seenMessageIds.add(id)}if(who==='admin'){const name=document.createElement('strong');name.className='sm-chat-sender';name.textContent='King Zarry';el.appendChild(name)}if(text){const body=document.createElement('div');body.textContent=String(text);el.appendChild(body)}(attachments||[]).forEach(a=>{if(!a||!/^https:\/\//i.test(String(a.url||'')))return;const type=String(a.type||'');let media;if(type.startsWith('image/')){media=document.createElement('img');media.src=a.url;media.alt=String(a.name||'Photo');media.loading='lazy'}else if(type.startsWith('video/')){media=document.createElement('video');media.src=a.url;media.controls=true;media.playsInline=true}else if(type.startsWith('audio/')){media=document.createElement('audio');media.src=a.url;media.controls=true}else return;media.className='sm-chat-attachment-preview';el.appendChild(media)});const stamp=document.createElement('time');stamp.textContent=time(at);el.appendChild(stamp);feed.appendChild(el);feed.scrollTop=feed.scrollHeight;return el}
function options(items){const wrap=document.createElement('div');wrap.className='sm-chat-options';items.forEach(label=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>choose(label));wrap.appendChild(b)});feed.appendChild(wrap);feed.scrollTop=feed.scrollHeight}
function typing(on){let el=feed.querySelector('.sm-chat-typing');if(on&&!el){el=document.createElement('div');el.className='sm-chat-typing';el.innerHTML='SHOPMORE is typing <span>•</span><span>•</span><span>•</span>';feed.appendChild(el)}if(!on&&el)el.remove();feed.scrollTop=feed.scrollHeight}
async function token(){try{if(window.sb&&window.sb.auth){const x=await window.sb.auth.getSession();return x.data.session?.access_token||''}}catch(e){}return ''}
async function request(action,data){const t=await token();const headers={'Content-Type':'application/json'};if(t)headers.Authorization='Bearer '+t;const r=await fetch('/api/support/chat',{method:'POST',headers,body:JSON.stringify({...data,action,conversationId:state.id,guestToken:state.guestToken,mode:state.humanMode?'human':'assistant'})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Support chat is temporarily unavailable');return j}
function persist(){try{localStorage.setItem(KEY,JSON.stringify({id:state.id,guestToken:state.guestToken,humanMode:state.humanMode}))}catch(e){}}
async function start(fresh){if(fresh){state.id='';state.guestToken='';state.orderNumber='';state.phone='';state.pendingOrder=false;try{localStorage.removeItem(KEY)}catch(e){}feed.replaceChildren()}
 if(!state.id){
  if(!fresh){const resumed=await request('resume',{});if(resumed.conversationId){state.id=resumed.conversationId;state.humanMode=!!resumed.humanMode;persist();(resumed.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'bot',m.created_at,m.attachments,m.id));if(!(resumed.messages||[]).length)addMessage('Hello! 👋 Welcome to SHOPMORE. What can I help you with today?','assistant');return}}
  const data=await request('start',{name:'',subject:state.humanMode?'Chat with King Zarry':'Customer support'});state.id=data.conversationId;state.guestToken=data.guestToken||'';persist();(data.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'bot',m.created_at,m.attachments,m.id));if(state.humanMode){addMessage('You’re now chatting with King Zarry. Send your message, photo or video here.','assistant')}else{addMessage('Are you contacting us regarding an existing order?','assistant');options(['YES','NO'])}return
 }
 const data=await request('history',{});feed.replaceChildren();(data.messages||[]).forEach(m=>addMessage(m.body,m.sender_type==='customer'?'user':m.sender_type==='admin'?'admin':'bot',m.created_at,m.attachments,m.id));if(!data.messages?.length)addMessage('Hello! 👋 Welcome to SHOPMORE. What can I help you with today?','assistant');
}
async function loadConfig(){try{const r=await fetch('/api/support/config',{cache:'no-store'});if(!r.ok)return;const j=await r.json();state.settings=j.settings||{};state.faqs=j.faqs||[];const presence=root.querySelector('#sm-chat-presence');if(presence){const online=!!state.settings.admin_online;presence.textContent=online?'Online · Chat with me':'Offline · Leave a message';presence.classList.toggle('is-online',online);presence.classList.toggle('is-offline',!online)}root.querySelectorAll('.sm-chat-online-indicator').forEach(indicator=>{indicator.classList.toggle('is-offline',!state.settings.admin_online);indicator.setAttribute('aria-label',state.settings.admin_online?'Admin online':'Admin offline')});const wa=String(state.settings.whatsapp_number||'').replace(/[^0-9]/g,'');const button=root.querySelector('#sm-chat-whatsapp');if(wa){button.disabled=false;button.onclick=()=>window.open('https://wa.me/'+wa,'_blank','noopener')}else{button.disabled=true;button.title='WhatsApp support number has not been configured yet'}const email=String(state.settings.support_email||'').trim(),emailButton=root.querySelector('#sm-chat-email');if(emailButton){if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){emailButton.disabled=false;emailButton.onclick=()=>{window.location.href='mailto:'+email}}else{emailButton.disabled=true;emailButton.title='Support email has not been configured yet'}}}catch(e){}}
async function send(text,extra){if(state.busy)return;const message=String(text??input.value).trim();if(!message&&!extra?.attachments?.length)return;state.busy=true;sendButton.disabled=true;input.disabled=true;const localMessage=addMessage(message||'Attachment', 'user',null,extra?.attachments);input.value='';typing(true);
 try{const result=await request('send',{message,orderNumber:extra?.orderNumber||state.orderNumber||'',phone:extra?.phone||state.phone||'',attachments:extra?.attachments||[]});typing(false);if(state.humanMode){const saved=(result.messages||[]).find(m=>m.sender_type==='customer');if(saved){if(localMessage&&!localMessage.dataset.messageId){localMessage.dataset.messageId=saved.id;seenMessageIds.add(saved.id)}}syncHumanMessages()}else{(result.messages||[]).filter(m=>m.sender_type==='assistant').forEach(m=>addMessage(m.body,'assistant',m.created_at,m.attachments,m.id));}}
 catch(e){typing(false);addMessage(e.message,'assistant')}
 finally{state.busy=false;sendButton.disabled=false;input.disabled=false;input.focus()}
}
async function choose(label){
 if(label==='YES'){addMessage(label,'user');addMessage('What do you need help with?','assistant');options(['Track my order','My order hasn’t arrived','I received the wrong item','My item is damaged','Cancel my order','Request a refund','Other order issue','Speak to a Human']);return}
 if(label==='NO'){addMessage(label,'user');addMessage('How can we help you today?','assistant');options(['Product information','Payment problems','Delivery information','Returns and refunds','How to place an order','Account problems','Speak to customer support']);return}
 if(/track my order|hasn’t arrived|wrong item|damaged|cancel my order|refund|other order issue/i.test(label)){addMessage(label,'user');addMessage('Enter your order number or tracking code. Guests must also verify with the phone number used at checkout.','assistant');await orderForm(label);return}
 if(/speak to (a )?human|speak to customer support/i.test(label)){humanForm();return}
 await send(label);
}
async function startHumanChat(){state.humanMode=true;state.id='';state.guestToken='';seenMessageIds.clear();feed.replaceChildren();try{await start(true);startHumanPolling()}catch(e){addMessage(e.message,'assistant')}}
async function syncHumanMessages(){if(!state.id||!state.humanMode)return;try{const data=await request('history',{});(data.messages||[]).forEach(m=>{if(m.sender_type==='admin')addMessage(m.body,'admin',m.created_at,m.attachments,m.id);else if(m.sender_type==='assistant')addMessage(m.body,'assistant',m.created_at,m.attachments,m.id)})}catch(e){}}
function startHumanPolling(){if(messageTimer)clearInterval(messageTimer);messageTimer=setInterval(()=>{if(panel.classList.contains('is-open')&&state.humanMode)syncHumanMessages()},4500)}
async function orderForm(issueLabel){state.pendingOrder=true;const accessToken=await token(),guest=!accessToken;const box=document.createElement('form');box.className='sm-chat-form';box.innerHTML='<input name="orderNumber" required maxlength="120" placeholder="Order number or tracking code"><input name="phone" inputmode="tel" maxlength="40" placeholder="Checkout phone number" '+(guest?'required':'')+'><textarea name="issue" rows="2" placeholder="Add details about the issue (optional for tracking)"></textarea><button type="submit">Continue securely</button>';box.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(box);box.remove();state.pendingOrder=false;state.orderNumber=String(f.get('orderNumber')||'');state.phone=String(f.get('phone')||'');const details=String(f.get('issue')||'').trim();await send((issueLabel||'Order support')+(details?' — '+details:''),{orderNumber:state.orderNumber,phone:state.phone})});feed.appendChild(box);feed.scrollTop=feed.scrollHeight}
async function submitMessage(){let value=input.value.trim();if(!value)return;if(state.pendingOrder){input.value='';await send(value);state.pendingOrder=false;input.placeholder='Type your message…';return}await send(value)}
form.addEventListener('submit',e=>{e.preventDefault();submitMessage()});
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submitMessage()}});
fileInput.addEventListener('change',async()=>{
 const files=Array.from(fileInput.files||[]);if(!files.length)return;
 if(files.length>4){addMessage('Attach up to 4 files per message.','assistant');fileInput.value='';return}
 if(files.some(file=>file.size>3*1024*1024)){addMessage('Each attachment must be smaller than 3 MB.','assistant');fileInput.value='';return}
 try{
  if(!state.id)await start(false);
  const attachments=[];
  for(const file of files){
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read '+file.name));reader.readAsDataURL(file)});
   const t=await token(),headers={'Content-Type':'application/json'};if(t)headers.Authorization='Bearer '+t;
   const r=await fetch('/api/support/attachment',{method:'POST',headers,body:JSON.stringify({conversationId:state.id,guestToken:state.guestToken,name:file.name,type:file.type,data})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Could not upload '+file.name);attachments.push(j.attachment);
  }
  await send('I attached '+files.map(file=>file.name).join(', '),{attachments});
 }catch(e){typing(false);addMessage(e.message,'assistant')}
 finally{fileInput.value=''}
});
launch.addEventListener('click',async()=>{panel.classList.add('is-open');launch.hidden=true;input.focus();if(!state.id){try{const saved=JSON.parse(localStorage.getItem(KEY)||'{}');state.id=saved.id||'';state.guestToken=saved.guestToken||'';state.humanMode=!!saved.humanMode;await start(false);if(state.humanMode)startHumanPolling()}catch(e){addMessage(e.message,'assistant')}}});
function closeAssistant(){panel.classList.remove('is-open');launch.hidden=false;launch.focus()}
root.querySelector('#sm-chat-close').addEventListener('click',closeAssistant);
root.querySelector('#sm-chat-avatar-toggle').addEventListener('click',closeAssistant);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('is-open'))closeAssistant()});
root.querySelector('#sm-chat-new').addEventListener('click',async()=>{try{await start(true)}catch(e){addMessage(e.message,'assistant')}});
root.querySelector('#sm-chat-clear').addEventListener('click',async()=>{if(!confirm('Permanently clear this conversation?'))return;try{if(state.id)await request('clear',{});await start(true)}catch(e){addMessage(e.message,'assistant')}});
root.querySelector('#sm-chat-human').addEventListener('click',startHumanChat);
loadConfig();if(presenceTimer)clearInterval(presenceTimer);presenceTimer=setInterval(loadConfig,30000);
})();