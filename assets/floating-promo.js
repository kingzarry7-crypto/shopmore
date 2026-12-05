(function(){
  'use strict';
  var selector='.promo', key='shopmore_flash_sale_position_v1', closedKey='shopmore_flash_sale_closed_session';
  var active=null, reopen=null, observer=null;
  function readPosition(){try{return JSON.parse(localStorage.getItem(key)||'null')}catch(e){return null}}
  function savePosition(el){try{localStorage.setItem(key,JSON.stringify({left:Math.round(el.getBoundingClientRect().left),top:Math.round(el.getBoundingClientRect().top)}))}catch(e){}}
  function place(el){var p=readPosition();if(!p)return;var maxLeft=Math.max(8,innerWidth-el.offsetWidth-8),maxTop=Math.max(8,innerHeight-70);el.style.left=Math.max(8,Math.min(maxLeft,Number(p.left)||8))+'px';el.style.top=Math.max(8,Math.min(maxTop,Number(p.top)||8))+'px';}
  function ensureReopen(){if(reopen&&reopen.isConnected)return;reopen=document.createElement('button');reopen.type='button';reopen.className='sm-promo-reopen';reopen.textContent='⚡ Flash Sale';reopen.setAttribute('aria-label','Show Flash Sale');reopen.addEventListener('click',function(){try{sessionStorage.removeItem(closedKey)}catch(e){}if(active){active.classList.remove('sm-promo-hidden');reopen.classList.remove('is-visible');}});document.body.appendChild(reopen);}
  function attach(el){
    if(!el||!el.classList.contains('has-promotion'))return;
    active=el;ensureReopen();el.classList.add('sm-floating-promo');
    if(!el.querySelector('.sm-promo-toolbar')){
      var toolbar=document.createElement('div');toolbar.className='sm-promo-toolbar';
      var drag=document.createElement('button');drag.type='button';drag.className='sm-promo-drag';drag.textContent='↕ Move';drag.setAttribute('aria-label','Drag to move Flash Sale');
      var spacer=document.createElement('span');spacer.className='sm-promo-spacer';
      var min=document.createElement('button');min.type='button';min.className='sm-promo-control';min.textContent='−';min.setAttribute('aria-label','Minimize Flash Sale');
      min.addEventListener('click',function(){el.classList.toggle('sm-promo-collapsed');min.textContent=el.classList.contains('sm-promo-collapsed')?'+':'−';min.setAttribute('aria-label',el.classList.contains('sm-promo-collapsed')?'Expand Flash Sale':'Minimize Flash Sale');});
      var close=document.createElement('button');close.type='button';close.className='sm-promo-control';close.textContent='×';close.setAttribute('aria-label','Hide Flash Sale');close.addEventListener('click',function(){el.classList.add('sm-promo-hidden');reopen.classList.add('is-visible');try{sessionStorage.setItem(closedKey,'1')}catch(e){}});
      toolbar.appendChild(drag);toolbar.appendChild(spacer);toolbar.appendChild(min);toolbar.appendChild(close);el.appendChild(toolbar);
      drag.addEventListener('pointerdown',function(ev){if(ev.button!==0&&ev.pointerType==='mouse')return;ev.preventDefault();var rect=el.getBoundingClientRect(),sx=ev.clientX,sy=ev.clientY,l=rect.left,t=rect.top;drag.setPointerCapture(ev.pointerId);function move(e){var left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,l+e.clientX-sx));var top=Math.max(8,Math.min(innerHeight-64,t+e.clientY-sy));el.style.left=left+'px';el.style.top=top+'px';}function end(){try{drag.releasePointerCapture(ev.pointerId)}catch(e){}drag.removeEventListener('pointermove',move);drag.removeEventListener('pointerup',end);drag.removeEventListener('pointercancel',end);savePosition(el);}drag.addEventListener('pointermove',move);drag.addEventListener('pointerup',end);drag.addEventListener('pointercancel',end);});
    }
    place(el);
    try{if(sessionStorage.getItem(closedKey)==='1'){el.classList.add('sm-promo-hidden');reopen.classList.add('is-visible')}}catch(e){}
  }
  function scan(){var el=document.querySelector(selector);if(el&&el.classList.contains('has-promotion'))attach(el);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan);else scan();
  observer=new MutationObserver(scan);observer.observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener('resize',function(){if(active&&active.classList.contains('sm-floating-promo'))place(active)});
})();