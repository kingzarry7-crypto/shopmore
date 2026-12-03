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
    scene.innerHTML='<svg class="promo-slap-art" viewBox="0 0 240 160" role="presentation" focusable="false"><defs><linearGradient id="smPants" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f4d19a"/><stop offset="1" stop-color="#b77936"/></linearGradient><linearGradient id="smShirt" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d9e7e0"/></linearGradient></defs><ellipse cx="111" cy="151" rx="70" ry="6" fill="#000" opacity=".3"/><g class="promo-slap-target"><path d="M96 29 Q91 10 108 8 Q127 10 124 31 L119 42 L101 42Z" fill="#3a2119"/><path d="M100 36 Q110 43 121 36 L126 48 Q143 51 150 69 L157 95 Q145 105 134 103 L130 77 L132 111 L146 150 L122 150 L111 116 L101 150 L76 150 L91 110 L89 78 L81 103 Q68 105 58 96 L68 67 Q75 51 94 47Z" fill="#d9a17c"/><path d="M91 45 Q110 39 130 45 L143 72 L137 91 Q111 99 84 91 L78 70Z" fill="url(#smShirt)" stroke="#b7c9be" stroke-width="2"/><path d="M84 91 Q110 99 137 91 L151 112 Q132 124 110 123 Q87 124 69 112Z" fill="url(#smPants)" stroke="#86562b" stroke-width="2"/><path d="M69 110 Q89 119 110 120 L102 151 L76 151 L83 130 L62 151 L48 151Z" fill="url(#smPants)" stroke="#86562b" stroke-width="2"/><path d="M110 120 Q132 119 151 110 L166 151 L146 151 L137 130 L141 151 L117 151Z" fill="url(#smPants)" stroke="#86562b" stroke-width="2"/><path d="M110 98 L110 120 M84 98 Q110 105 137 98" stroke="#8e5c2c" stroke-width="2" fill="none"/><path d="M83 54 Q67 68 65 91 M137 54 Q151 68 151 88" stroke="#d9a17c" stroke-width="10" stroke-linecap="round" fill="none"/></g><g class="promo-slap-hand"><path d="M185 12 Q192 5 197 14 L198 31 L205 17 Q212 12 215 20 L207 43 Q203 56 191 58 L174 52 Q166 48 169 35 L176 16 Q181 9 185 12Z" fill="#d99b73" stroke="#8e5b43" stroke-width="2"/><path d="M175 46 Q185 57 197 53" fill="none" stroke="#8e5b43" stroke-width="2"/></g><g class="promo-slap-impact"><path d="M153 72l8-10 4 12 13-4-7 12 11 8-14 1-4 13-7-11-12 7 4-13-12-6 13-3Z" fill="#ffe16b" stroke="#e5a923" stroke-width="2"/><text x="157" y="83" font-size="10" font-weight="900" fill="#713b08">SLAP!</text></g><g class="promo-cash"><g transform="translate(20 16) rotate(-18)"><rect width="29" height="17" rx="2" fill="#a7e8b4" stroke="#197443" stroke-width="1.5"/><circle cx="14" cy="8" r="4" fill="none" stroke="#197443"/></g><g transform="translate(186 5) rotate(18)"><rect width="27" height="16" rx="2" fill="#a7e8b4" stroke="#197443" stroke-width="1.5"/><circle cx="13" cy="8" r="4" fill="none" stroke="#197443"/></g><g transform="translate(34 62) rotate(12)"><rect width="25" height="15" rx="2" fill="#a7e8b4" stroke="#197443" stroke-width="1.5"/><circle cx="12" cy="7" r="3" fill="none" stroke="#197443"/></g><g transform="translate(177 76) rotate(-12)"><rect width="24" height="14" rx="2" fill="#a7e8b4" stroke="#197443" stroke-width="1.5"/><circle cx="12" cy="7" r="3" fill="none" stroke="#197443"/></g></g></svg><span class="promo-slap-caption">ONE SLAP. MORE SAVINGS.</span>';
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