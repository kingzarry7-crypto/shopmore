(function(){
  var current=null,tick=null,refresh=null,busy=false;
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
    scene.innerHTML='<svg class="promo-slap-art" viewBox="0 0 220 150" role="presentation" focusable="false"><defs><linearGradient id="smPants" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f3c987"/><stop offset="1" stop-color="#b77a36"/></linearGradient></defs><ellipse cx="109" cy="137" rx="78" ry="8" fill="#000" opacity=".22"/><circle cx="110" cy="23" r="14" fill="#9b5d3d"/><path d="M96 38 Q110 31 124 38 L135 72 Q129 83 121 87 L118 134 L99 134 L94 91 L87 134 L68 134 L75 82 Q64 75 68 61 L79 40Z" fill="#e9b98c"/><path d="M76 43 Q109 30 132 43 L143 79 Q126 91 109 87 Q88 91 66 79Z" fill="#f7f4ee" stroke="#d6cfc2" stroke-width="2"/><path d="M66 78 Q109 92 143 78 L137 103 Q110 112 72 102Z" fill="url(#smPants)" stroke="#8e5c2c" stroke-width="2"/><path d="M72 101 L109 104 L105 135 L83 135 L79 115 L75 135 L58 135Z" fill="url(#smPants)" stroke="#8e5c2c" stroke-width="2"/><path d="M109 104 L137 101 L145 135 L125 135 L119 115 L116 135 L101 135Z" fill="url(#smPants)" stroke="#8e5c2c" stroke-width="2"/><path d="M109 91 L109 133" stroke="#8e5c2c" stroke-width="2" opacity=".65"/><g class="promo-slap-hand"><path d="M167 18 Q174 8 181 16 L188 32 L191 9 Q194 2 199 8 L199 31 L205 14 Q210 9 213 16 L207 42 Q204 54 191 58 L172 52 Q162 46 167 18Z" fill="#d99b73" stroke="#8e5b43" stroke-width="2"/><path d="M174 46 Q181 57 194 55" fill="none" stroke="#8e5b43" stroke-width="2"/></g><g class="promo-slap-burst"><path d="M145 71l9-9 2 13 12-5-6 12 11 6-14 2-2 13-8-10-10 7 4-13-12-5 13-3Z" fill="#ffe16b" stroke="#e5a923" stroke-width="2"/><text x="151" y="83" font-size="11" font-weight="900" fill="#7a3d08">SLAP!</text></g><g class="promo-cash"><g transform="translate(18 16) rotate(-18)"><rect width="28" height="16" rx="2" fill="#a7e8b4" stroke="#197443"/><circle cx="14" cy="8" r="4" fill="none" stroke="#197443"/></g><g transform="translate(184 70) rotate(20)"><rect width="25" height="15" rx="2" fill="#a7e8b4" stroke="#197443"/><circle cx="12" cy="7" r="4" fill="none" stroke="#197443"/></g><g transform="translate(42 72) rotate(12)"><rect width="24" height="14" rx="2" fill="#a7e8b4" stroke="#197443"/><circle cx="12" cy="7" r="3" fill="none" stroke="#197443"/></g><g transform="translate(150 8) rotate(-12)"><rect width="23" height="14" rx="2" fill="#a7e8b4" stroke="#197443"/><circle cx="11" cy="7" r="3" fill="none" stroke="#197443"/></g></g></svg><span class="promo-slap-caption">ONE SLAP. MORE SAVINGS.</span>';
    var inner=document.createElement('div');inner.className='promo-inner';
    var marquee=document.createElement('div');marquee.className='promo-marquee';marquee.setAttribute('aria-hidden','true');
    var track=document.createElement('div');track.className='promo-marquee-track';
    for(var i=0;i<2;i++){var span=document.createElement('span');span.textContent=label;track.appendChild(span);}
    marquee.appendChild(track);inner.appendChild(marquee);
    var clock=document.createElement('div');clock.className='promo-countdown';clock.setAttribute('role','timer');clock.setAttribute('aria-live','off');
    var cap=document.createElement('span');cap.className='promo-countdown-label';cap.textContent=p.ends_at?'ENDS IN':'ONGOING';
    var value=document.createElement('strong');value.setAttribute('data-promo-countdown','');value.textContent=p.ends_at?'--d --:--:--':'NO END DATE';
    clock.appendChild(cap);clock.appendChild(value);inner.appendChild(clock);bar.appendChild(scene);bar.appendChild(inner);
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
    if(!document.querySelector('.promo'))return false;
    load();if(!refresh)refresh=setInterval(load,60000);return true;
  }
  if(!start()){
    var observer=new MutationObserver(function(){if(start())observer.disconnect();});
    observer.observe(document.documentElement,{childList:true,subtree:true});
    // Keep observing until the SPA mounts its shared header and ticker.
  }
})();