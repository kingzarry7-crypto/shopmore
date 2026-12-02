(function(){
'use strict';
var busy=false,countdownTimer=null;
function esc(v){return String(v==null?'':v).replace(/[&<>'"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]})}
function money(v){return '₦'+Number(v||0).toLocaleString('en-NG',{maximumFractionDigits:0})}
function activeRows(rows){var now=Date.now();return rows.filter(function(p){if(!p||typeof p!=='object'||p.active===false)return false;var start=p.starts_at?Date.parse(p.starts_at):0,end=p.ends_at?Date.parse(p.ends_at):Infinity;return (!p.starts_at||Number.isFinite(start)&&start<=now)&&(!p.ends_at||Number.isFinite(end)&&end>now)&&Number(p.discount_value)>0})}
function countdownText(end){if(!end)return 'Ongoing';var ms=Date.parse(end)-Date.now();if(!Number.isFinite(ms))return 'Time unavailable';if(ms<=0)return 'Ended';var s=Math.floor(ms/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),sec=s%60;return (d?d+'d ':'')+[h,m,sec].map(function(n){return String(n).padStart(2,'0')}).join(':')}
function updateCountdowns(){document.querySelectorAll('[data-promo-end]').forEach(function(el){var end=el.getAttribute('data-promo-end');el.textContent=countdownText(end);if(end)el.setAttribute('aria-label','Promotion ends in '+countdownText(end));});}
function startCountdowns(){updateCountdowns();if(!countdownTimer)countdownTimer=setInterval(updateCountdowns,1000)}
function card(p,i){
 var isPercent=p.discount_type==='percentage',discount=isPercent?Number(p.discount_value).toLocaleString('en-NG',{maximumFractionDigits:2})+'% OFF':money(p.discount_value)+' OFF';
 var scope=p.scope==='all'?'All products':p.scope==='category'?'Selected categories':'Selected products';
 var description=String(p.description||'Save more when you shop. Discount is applied automatically at checkout.').trim();if(description.length>100)description=description.slice(0,97)+'…';
 var countdown=p.ends_at?'<span class="shopmore-promo-countdown" data-promo-end="'+esc(p.ends_at)+'">--:--:--</span>':'<span class="shopmore-promo-countdown">Ongoing</span>';
 return '<article class="shopmore-promo-card" style="--promo-delay:'+(i*80)+'ms"><div class="shopmore-promo-top"><span class="shopmore-promo-tag">Limited-time offer</span><strong class="shopmore-promo-discount'+(isPercent?' is-percentage':'')+'">'+esc(discount)+'</strong></div><div class="shopmore-promo-copy"><h3>'+esc(p.name||'Shop More special offer')+'</h3><p>'+esc(description)+'</p></div><div class="shopmore-promo-bottom"><span class="shopmore-promo-scope">'+scope+'</span>'+countdown+'<a class="shopmore-promo-cta" href="#/shop">Shop <span aria-hidden="true">→</span></a></div></article>';
}
async function render(){
 var section=document.getElementById('shopmore-promotions'),grid=document.getElementById('shopmore-promotion-grid');
 if(!section||!grid||section.dataset.loaded==='true'||busy)return;
 busy=true;section.dataset.loaded='true';
 try{var response=await fetch('/api/promotions',{cache:'no-store'});if(!response.ok)throw new Error('Promotions unavailable');var data=await response.json(),rows=activeRows(Array.isArray(data.promotions)?data.promotions:[]).slice(0,5);
 if(!rows.length){section.hidden=true;return;}grid.innerHTML=rows.map(card).join('');section.hidden=false;startCountdowns();
 }catch(error){section.hidden=true;section.dataset.loaded='false'}finally{busy=false}
}
function productEligible(promo,productId,category){
 if(promo.scope==='all')return true;
 if(promo.scope==='category')return Array.isArray(promo.categories)&&promo.categories.some(function(x){return String(x).toLowerCase()===String(category).toLowerCase()});
 if(promo.scope==='products')return Array.isArray(promo.product_ids)&&promo.product_ids.map(String).indexOf(String(productId))!==-1;
 return false;
}
function renderProductPromotions(){
 var mount=document.getElementById('product-promotion-offers');if(!mount||mount.dataset.loaded==='true')return;
 mount.dataset.loaded='true';
 fetch('/api/promotions',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('Promotions unavailable');return r.json()}).then(function(data){
 var id=mount.getAttribute('data-product-id'),category=mount.getAttribute('data-product-category'),offers=activeRows(Array.isArray(data.promotions)?data.promotions:[]).filter(function(p){return productEligible(p,id,category)}).slice(0,5);
 if(!offers.length){mount.hidden=true;return;}
 mount.innerHTML='<div class="product-promotion-heading"><span class="product-promotion-icon" aria-hidden="true">%</span><div><strong>Special offers for this item</strong><small>Available promotions</small></div></div><div class="product-promotion-list">'+offers.map(function(p,i){
 var isPercent=p.discount_type==='percentage',amount=isPercent?Number(p.discount_value).toLocaleString('en-NG',{maximumFractionDigits:2})+'% off':money(p.discount_value)+' off';
 var minimum=Number(p.minimum_subtotal)>0?'<small class="product-promotion-minimum">Minimum order: '+money(p.minimum_subtotal)+'</small>':'';
 var countdown=p.ends_at?'<span class="product-promotion-countdown" data-promo-end="'+esc(p.ends_at)+'">--:--:--</span>':'<span class="product-promotion-countdown">Ongoing</span>';
 return '<article class="product-promotion-row" style="--offer-delay:'+(i*65)+'ms"><span class="product-promotion-value'+(isPercent?' is-percentage':'')+'">'+esc(amount)+'</span><div class="product-promotion-copy"><strong>'+esc(p.name||'Special offer')+'</strong><small>'+esc(p.description||'This offer is available on this product.')+'</small>'+minimum+'</div><span class="product-promotion-auto">Auto-applied at checkout</span>'+countdown+'</article>';
 }).join('')+'</div>';mount.hidden=false;startCountdowns();
 }).catch(function(){mount.hidden=true;mount.dataset.loaded='false'});
}
function watch(){var root=document.getElementById('app');if(!root)return;var observer=new MutationObserver(function(){render();renderProductPromotions()});observer.observe(root,{childList:true,subtree:true});render();renderProductPromotions()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch,{once:true});else watch();
function refresh(){var section=document.getElementById('shopmore-promotions');if(section)section.dataset.loaded='false';var mount=document.getElementById('product-promotion-offers');if(mount)mount.dataset.loaded='false';render();renderProductPromotions();}\nwindow.ShopMorePromotionShowcase={refresh:refresh};\nwindow.setInterval(refresh,30000);
})();