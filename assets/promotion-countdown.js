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
    scene.innerHTML='<svg class="promo-slap-art" viewBox="0 0 210 128" role="img" aria-label="A realistic soft pink cushion is struck by a hand, compresses, and releases money"><defs><radialGradient id="smCushionPink" cx="34%" cy="22%" r="82%"><stop offset="0" stop-color="#ffd9e5"/><stop offset=".28" stop-color="#f7a9c0"/><stop offset=".62" stop-color="#df7898"/><stop offset="1" stop-color="#9e405e"/></radialGradient><linearGradient id="smCushionSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d3855" stop-opacity=".55"/><stop offset=".22" stop-color="#f7b5c8" stop-opacity=".1"/><stop offset=".72" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#76283f" stop-opacity=".48"/></linearGradient><radialGradient id="smHandTone" cx="30%" cy="20%" r="90%"><stop offset="0" stop-color="#ffe0ca"/><stop offset=".5" stop-color="#eeb394"/><stop offset="1" stop-color="#a96550"/></radialGradient><filter id="smSoftShadow" x="-30%" y="-30%" width="160%" height="180%"><feGaussianBlur stdDeviation="4"/></filter><filter id="smFabric" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="2" seed="8"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .12"/></feComponentTransfer><feBlend in="SourceGraphic" mode="soft-light"/></filter><linearGradient id="smShorts" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34343a"/><stop offset="1" stop-color="#09090c"/></linearGradient></defs><g class="slap-impact" fill="none" stroke="#d8a64f" stroke-linecap="round" stroke-width="2.5"><path d="M100 39l-7-13M115 34l1-16M130 39l9-12M82 48L68 43M145 51l14-4"/></g><g class="slap-cushion"><ellipse cx="113" cy="113" rx="55" ry="7" fill="#000" opacity=".2" filter="url(#smSoftShadow)"/><path d="M62 78C58 60 70 48 88 48C98 48 106 55 114 60C122 54 132 48 143 49C162 50 172 64 168 82L164 99C161 111 149 116 132 115L84 114C67 113 61 101 62 78Z" fill="url(#smCushionPink)" stroke="#a64c69" stroke-width="1.4" filter="url(#smFabric)"/><path d="M62 78C58 60 70 48 88 48C98 48 106 55 114 60C122 54 132 48 143 49C162 50 172 64 168 82L164 99C161 111 149 116 132 115L84 114C67 113 61 101 62 78Z" fill="url(#smCushionSide)" opacity=".8"/><path d="M114 60C110 73 109 91 113 108" fill="none" stroke="#87364f" stroke-width="2" opacity=".62"/><path d="M70 68C77 56 91 54 101 61M127 61C139 54 153 58 160 69" fill="none" stroke="#ffe0e9" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M76 102C91 109 137 111 154 102" fill="none" stroke="#7d304a" stroke-width="1.5" opacity=".35"/><path d="M81 111L147 112L143 124L87 123Z" fill="url(#smShorts)" stroke="#111" stroke-width="1"/><path d="M114 113L114 123" stroke="#666" stroke-width="1" opacity=".7"/></g><g class="slap-hand" stroke="#a76c57" stroke-width="1.1" stroke-linejoin="round"><path d="M150 6C146 4 142 6 140 11L133 31C131 36 134 40 138 39C141 39 143 36 145 31L149 21L145 42C144 47 147 50 151 49C155 49 156 46 157 41L161 21L159 43C159 48 162 51 166 50C170 49 171 46 171 41L172 23L174 40C175 45 178 47 182 45C186 43 185 39 184 34L181 13C180 4 174 1 166 2Z" fill="url(#smHandTone)"/><path d="M139 33L132 42C129 46 131 50 135 51C139 52 142 48 145 44L151 36" fill="url(#smHandTone)"/><path d="M149 12L143 30M162 9L158 25M174 10L173 25" fill="none" stroke="#ffe4d4" stroke-width="1.4" opacity=".7" stroke-linecap="round"/></g></svg><div class="promo-cash" aria-hidden="true"><span class="promo-note note-one">₦</span><span class="promo-note note-two">₦</span><span class="promo-note note-three">₦</span><span class="promo-coin coin-one">₦</span><span class="promo-coin coin-two">₦</span></div>';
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