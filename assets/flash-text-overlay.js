(function () {
  'use strict';
  if (document.getElementById('smFlash') || !window.__shopMoreSettings || window.__shopMoreSettings.flash_text_enabled !== true) return;

  var settings = window.__shopMoreSettings;
  var lines = String(settings.flash_text_lines || 'Flash Sale\n30% Off\nToday Only\nShop Now\nshopmore.best')
    .split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 10);
  if (!lines.length) return;

  var colors = ['#ff2d6f', '#ffe14d', '#35e0ff', '#7dff6b', '#ff9f1c', '#c77dff'];
  var animations = [
    [{ transform: 'scale(5) rotate(-8deg)', opacity: 0 }, { transform: 'scale(.9) rotate(2deg)', opacity: 1, offset: .6 }, { transform: 'scale(1.08)', offset: .8 }, { transform: 'scale(1)', opacity: 1 }],
    [{ transform: 'translateX(-120%) skewX(25deg)', opacity: 0 }, { transform: 'translateX(6%) skewX(-6deg)', opacity: 1, offset: .7 }, { transform: 'translateX(0)', opacity: 1 }],
    [{ transform: 'translateY(120%) scale(.4)', opacity: 0 }, { transform: 'translateY(-6%) scale(1.15)', opacity: 1, offset: .7 }, { transform: 'translateY(0) scale(1)', opacity: 1 }],
    [{ transform: 'rotate(-540deg) scale(.1)', opacity: 0 }, { transform: 'rotate(8deg) scale(1.1)', opacity: 1, offset: .75 }, { transform: 'rotate(0) scale(1)', opacity: 1 }]
  ];
  var dailyLimit = Math.max(1, Math.min(10, Number(settings.flash_text_max_per_day) || 1));
  var today = new Date();
  var dayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  var storageKey = 'shopmore_flash_text_daily_' + dayKey;
  function shownToday() {
    try { return Math.max(0, Number(window.localStorage.getItem(storageKey)) || 0); } catch (_) { return 0; }
  }
  if (shownToday() >= dailyLimit) return;
  try { window.localStorage.setItem(storageKey, String(shownToday() + 1)); } catch (_) {}

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var activeIndex = 0;
  var timer = null;
  var audioContext = null;
  var soundOn = false;
  var overlay = document.createElement('div');
  overlay.id = 'smFlash';
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-atomic', 'true');
  overlay.setAttribute('role', 'status');
  var close = document.createElement('button');
  close.id = 'smFlashClose';
  close.type = 'button';
  close.setAttribute('aria-label', 'Close flash promotion');
  close.textContent = '✕';

  var style = document.createElement('style');
  style.id = 'smFlashStyles';
  style.textContent = '#smFlash{position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-weight:900;line-height:.95;letter-spacing:1px;white-space:pre-line;text-transform:uppercase;padding:0 4vw;pointer-events:none;background:transparent;color:var(--c,#ff2d6f);-webkit-text-stroke:2px rgba(0,0,0,.55);paint-order:stroke fill;text-shadow:0 0 14px var(--c,#ff2d6f),0 0 34px var(--c,#ff2d6f),0 6px 0 rgba(0,0,0,.35)}#smFlashClose{position:fixed;top:max(12px,env(safe-area-inset-top));right:12px;z-index:99999;width:40px;height:40px;border:0;border-radius:50%;background:rgba(0,0,0,.72);color:#fff;font-size:18px;cursor:pointer;display:grid;place-items:center;box-shadow:0 2px 12px rgba(0,0,0,.3)}#smFlashClose:focus-visible{outline:3px solid #fff;outline-offset:3px}@media(prefers-reduced-motion:reduce){#smFlash{-webkit-text-stroke:1px rgba(0,0,0,.45);text-shadow:0 0 8px var(--c,#ff2d6f)}}';
  document.head.appendChild(style);
  document.body.appendChild(overlay);
  document.body.appendChild(close);

  function getAudioContext() {
    if (!audioContext) {
      var AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      audioContext = new AudioCtor();
    }
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  }
  function boom() {
    if (!soundOn) return;
    try {
      var context = getAudioContext();
      if (!context) return;
      var now = context.currentTime;
      var oscillator = context.createOscillator();
      var gain = context.createGain();
      oscillator.frequency.setValueAtTime(220, now);
      oscillator.frequency.exponentialRampToValueAtTime(40, now + .25);
      gain.gain.setValueAtTime(.22, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + .3);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + .32);
    } catch (_) {}
  }
  function fit(text) {
    var words = text.split(/\s+/);
    var longest = Math.max.apply(null, words.map(function (word) { return word.length; }));
    var rows = text.split('\n').length;
    return Math.max(24, Math.min(190, window.innerWidth * .9 / (longest * .7), window.innerHeight * .8 / rows));
  }
  function show() {
    if (!overlay.isConnected) return;
    var message = lines[activeIndex % lines.length].toUpperCase();
    overlay.style.setProperty('--c', colors[activeIndex % colors.length]);
    overlay.textContent = message.split(' ').length <= 3 ? message.replace(/ /g, '\n') : message;
    overlay.style.fontSize = fit(message) + 'px';
    if (!reduceMotion && typeof overlay.animate === 'function') {
      overlay.animate(animations[activeIndex % animations.length], { duration: 650, easing: 'cubic-bezier(.2,.9,.3,1)' });
    }
    boom();
    activeIndex += 1;
  }
  function closeOverlay() {
    if (!overlay.isConnected) return;
    if (timer) window.clearInterval(timer);
    timer = null;
    overlay.remove();
    close.remove();
    style.remove();
    if (audioContext && audioContext.state !== 'closed') {
      try { audioContext.close(); } catch (_) {}
    }
  }

  window.addEventListener('pointerdown', function enableSound() {
    soundOn = true;
    getAudioContext();
  }, { once: true, passive: true });
  close.addEventListener('click', closeOverlay);
  window.addEventListener('resize', function () {
    if (overlay.isConnected) overlay.style.fontSize = fit(overlay.textContent.replace(/\n/g, ' ')) + 'px';
  }, { passive: true });
  show();
  timer = window.setInterval(show, 1900);
})();
