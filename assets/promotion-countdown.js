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
    scene.innerHTML='<div class="promo-photo" aria-hidden="true"></div><div class="promo-impact" aria-hidden="true"></div><div class="promo-cash" aria-hidden="true"><span class="promo-note note-one">₦</span><span class="promo-note note-two">₦</span><span class="promo-note note-three">₦</span><span class="promo-coin coin-one">₦</span><span class="promo-coin coin-two">₦</span></div><span class="promo-slap-caption">SHOP MORE. SAVE MORE.</span>';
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