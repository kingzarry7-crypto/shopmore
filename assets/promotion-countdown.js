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
    var inner=document.createElement('div');inner.className='promo-inner';
    var marquee=document.createElement('div');marquee.className='promo-marquee';marquee.setAttribute('aria-hidden','true');
    var track=document.createElement('div');track.className='promo-marquee-track';
    for(var i=0;i<2;i++){var span=document.createElement('span');span.textContent=label;track.appendChild(span);}
    marquee.appendChild(track);inner.appendChild(marquee);
    var clock=document.createElement('div');clock.className='promo-countdown';clock.setAttribute('role','timer');clock.setAttribute('aria-live','off');
    var cap=document.createElement('span');cap.className='promo-countdown-label';cap.textContent=p.ends_at?'ENDS IN':'ONGOING';
    var value=document.createElement('strong');value.setAttribute('data-promo-countdown','');value.textContent=p.ends_at?'--d --:--:--':'NO END DATE';
    clock.appendChild(cap);clock.appendChild(value);inner.appendChild(clock);bar.appendChild(inner);
    bar.classList.add('has-promotion');
    bar.setAttribute('aria-label',label+(p.ends_at?' · countdown to promotion expiry':' · no expiry date set'));
  }
  function load(){
    if(busy)return;busy=true;
    fetch('/api/promotions',{cache:'no-store'}).then(function(r){return r.ok?r.json():{promotions:[]};}).then(function(data){
      var list=Array.isArray(data.promotions)?data.promotions.filter(function(x){return x&&x.active!==false;}):[],now=Date.now();
      var p=list.find(function(x){return !x.ends_at||Date.parse(x.ends_at)>now;}),bar=document.querySelector('.promo');
      if(!bar)return;
      if(!p){current=null;bar.classList.remove('has-promotion');bar.removeAttribute('aria-label');bar.textContent='';if(tick){clearInterval(tick);tick=null;}return;}
      if(!p.ends_at||Number.isFinite(Date.parse(p.ends_at))){current=p;draw(bar,p);update();if(!tick)tick=setInterval(update,1000);}
    }).catch(function(){}).finally(function(){busy=false;});
  }
  function start(){
    if(!document.querySelector('.promo'))return false;
    load();if(!refresh)refresh=setInterval(load,60000);return true;
  }
  if(!start()){
    var observer=new MutationObserver(function(){if(start())observer.disconnect();});
    observer.observe(document.documentElement,{childList:true,subtree:true});
    setTimeout(function(){observer.disconnect();},10000);
  }
})();