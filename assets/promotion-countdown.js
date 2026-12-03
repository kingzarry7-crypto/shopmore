(function(){
  var current=null,tick=null,refresh=null,busy=false,mountedBar=null;
  function remaining(ms){
    var s=Math.max(0,Math.floor(ms/1000));
    return {d:String(Math.floor(s/86400)).padStart(2,'0'),h:String(Math.floor(s%86400/3600)).padStart(2,'0'),m:String(Math.floor(s%3600/60)).padStart(2,'0'),s:String(s%60).padStart(2,'0'),expired:s===0};
  }
  function update(){
    var bar=document.querySelector('.promo'),el=bar&&bar.querySelector('[data-promo-countdown]');
    if(!el||!current||!current.ends_at)return;
    var t=remaining(Date.parse(current.ends_at)-Date.now());
    if(t.expired){el.textContent='OFFER ENDED';load();return;}
    el.textContent=t.d+'d '+t.h+':'+t.m+':'+t.s;
    el.setAttribute('aria-label',t.d+' days, '+t.h+' hours, '+t.m+' minutes and '+t.s+' seconds remaining');
  }
  function draw(bar,p){
    var offer=p.discount_type==='percentage'?Number(p.discount_value)+'% OFF':'₦'+Number(p.discount_value).toLocaleString('en-NG')+' OFF';
    var minimum=Number(p.minimum_subtotal||0),eligibility=minimum>0?' · MINIMUM ORDER ₦'+minimum.toLocaleString('en-NG'):'';
    var label='LIMITED-TIME OFFER · '+String(p.name||'SHOP MORE DEALS')+' · '+offer+eligibility+' · DISCOUNT APPLIED AUTOMATICALLY AT CHECKOUT';
    bar.textContent='';
    var scene=document.createElement('div');scene.className='promo-slap-scene';scene.setAttribute('aria-hidden','true');
    scene.innerHTML='<svg class="promo-slap-art" viewBox="0 0 210 128" role="img" aria-label="A hand slaps a pink cushion character, which bounces and releases money"><defs><linearGradient id="smCushionPink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb5d2"/><stop offset=".55" stop-color="#f47eae"/><stop offset="1" stop-color="#d94f88"/></linearGradient><linearGradient id="smHandTone" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd1b4"/><stop offset="1" stop-color="#d98e70"/></linearGradient></defs><g class="slap-impact" fill="none" stroke="#f5d58b" stroke-linecap="round" stroke-width="3"><path d="M100 38l-7-13M115 34l1-16M130 39l9-12M82 48L68 43M145 51l14-4"/></g><g class="slap-cushion"><ellipse cx="113" cy="112" rx="52" ry="7" fill="#000" opacity=".16"/><path d="M61 75Q59 56 79 54L146 54Q169 56 169 77L165 100Q162 111 146 112L82 112Q63 109 61 94Z" fill="url(#smCushionPink)" stroke="#b93f76" stroke-width="2"/><path d="M72 91Q113 103 158 91" fill="none" stroke="#ffcae0" stroke-width="2" opacity=".7"/><path d="M96 78q5-7 10 0M126 78q5-7 10 0" fill="none" stroke="#51243b" stroke-width="3" stroke-linecap="round"/><path d="M108 88q8 8 16 0" fill="none" stroke="#51243b" stroke-width="2.5" stroke-linecap="round"/><path d="M88 108h56l-5 12H94Z" fill="#24242a" stroke="#111" stroke-width="1.5"/><path d="M113 108v12" stroke="#555" stroke-width="1.5"/></g><g class="slap-hand" stroke="#9c5e4a" stroke-width="1.5" stroke-linejoin="round"><path d="M150 7q-5-3-8 2l-8 24q-2 6 3 8 4 1 6-4l6-14-4 19q-1 6 4 7 5 0 6-6l4-19-1 20q0 6 5 6 5 0 5-6l1-21 2 16q1 6 6 5 5-1 4-7l-3-27q-1-12-13-14Z" fill="url(#smHandTone)"/><path d="M139 34l-7 9q-4 5 0 8 4 3 8-2l8-11" fill="url(#smHandTone)"/></g></svg><div class="promo-impact" aria-hidden="true"></div><div class="promo-cash" aria-hidden="true"><span class="promo-note note-one">₦</span><span class="promo-note note-two">₦</span><span class="promo-note note-three">₦</span><span class="promo-coin coin-one">₦</span><span class="promo-coin coin-two">₦</span></div>';
    var inner=document.createElement('div');inner.className='promo-inner';
    var message=document.createElement('div');message.className='promo-message';
    var kicker=document.createElement('span');kicker.className='promo-kicker';kicker.textContent='DECEMBER SALES · LIMITED TIME';
    var headline=document.createElement('strong');headline.className='promo-headline';headline.textContent=String(p.name||'SHOPMORE DECEMBER SALE');
    var discount=document.createElement('span');discount.className='promo-discount';discount.textContent=offer;
    var detail=document.createElement('span');detail.className='promo-detail';detail.textContent=(eligibility?eligibility.replace(/^ · /,'')+' · ':'')+'Discount applied automatically at checkout';
    message.appendChild(kicker);message.appendChild(headline);message.appendChild(discount);message.appendChild(detail);
    var clock=document.createElement('div');clock.className='promo-countdown';clock.setAttribute('role','timer');clock.setAttribute('aria-live','off');
    var cap=document.createElement('span');cap.className='promo-countdown-label';cap.textContent=p.ends_at?'ENDS IN':'ONGOING';
    var value=document.createElement('strong');value.setAttribute('data-promo-countdown','');value.textContent=p.ends_at?'--d --:--:--':'NO END DATE';
    clock.appendChild(cap);clock.appendChild(value);inner.appendChild(message);inner.appendChild(clock);bar.appendChild(scene);bar.appendChild(inner);
    bar.classList.add('has-promotion');
    bar.setAttribute('aria-label',label+(p.ends_at?' · countdown to promotion expiry':' · no expiry date set'));
  }
  function load(){
    if(busy)return;busy=true;
    fetch('/api/promotions',{cache:'no-store',headers:{Accept:'application/json'}})
      .then(function(response){
        if(!response.ok)throw new Error('Promotion service unavailable ('+response.status+')');
        return response.json();
      })
      .then(function(data){
        if(!data||!Array.isArray(data.promotions))throw new Error('Promotion service returned an invalid response');
        var now=Date.now();
        var list=data.promotions.filter(function(x){
          if(!x||x.active===false)return false;
          var start=x.starts_at?Date.parse(x.starts_at):0;
          var end=x.ends_at?Date.parse(x.ends_at):Infinity;
          return (!x.starts_at||Number.isFinite(start)&&start<=now)&&(!x.ends_at||Number.isFinite(end)&&end>now);
        });
        var p=list[0],bar=document.querySelector('.promo');
        if(!bar)return;
        if(!p){
          current=null;bar.classList.remove('has-promotion');bar.removeAttribute('aria-label');
          bar.textContent='';if(tick){clearInterval(tick);tick=null;}return;
        }
        current=p;draw(bar,p);update();if(!tick)tick=setInterval(update,1000);
      })
      .catch(function(error){
        var bar=document.querySelector('.promo');
        if(bar){bar.classList.remove('has-promotion');bar.textContent='Promotions are temporarily unavailable. Please check back shortly.';bar.setAttribute('role','status');}
        console.error('ShopMore promotion ticker:',error&&error.message?error.message:error);
      })
      .finally(function(){busy=false;});
  }
  function start(){
    var bar=document.querySelector('.promo');
    if(!bar)return false;
    if(bar!==mountedBar){mountedBar=bar;load();}
    if(!refresh)refresh=setInterval(load,60000);
    return true;
  }
  if(!start()){
    var observer=new MutationObserver(function(){start();});
    observer.observe(document.documentElement,{childList:true,subtree:true});
    // Keep observing until the SPA mounts its shared header and ticker.
  }
})();