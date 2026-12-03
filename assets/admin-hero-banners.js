/* ShopMore admin homepage hero manager. Loaded after admin.html's authenticated shell. */
(function () {
  'use strict';
  var rows = [], editing = null;
  function escape(value) { return String(value == null ? '' : value).replace(/[&<>'"]/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]); }); }
  function heroBannersView() {
    return '<section class="panel"><div class="row" style="justify-content:space-between"><div><h2>Homepage hero banners</h2><p class="muted small">Add, edit, publish, pause, reorder or remove the large promotional slides on the ShopMore homepage. Changes go live without a storefront code deployment.</p></div><button class="btn light" type="button" id="hero-refresh">Refresh</button></div><div id="hero-banner-list" class="product-list">Loading banners…</div></section><section class="panel"><h2 id="hero-form-title">Add a hero banner</h2><form id="hero-banner-form" class="grid2"><input type="hidden" name="id"><div class="field"><label>Small eyebrow text</label><input name="eyebrow" maxlength="70" placeholder="SHOP MORE EVERYDAY"></div><div class="field"><label>Badge text</label><input name="badge_text" maxlength="100" placeholder="LIMITED-TIME OFFER"></div><div class="field full"><label>Heading</label><input name="title" maxlength="140" required placeholder="Find something you love."></div><div class="field full"><label>Description</label><textarea name="description" rows="3" maxlength="500" placeholder="Short supporting message"></textarea></div><div class="field"><label>Button label</label><input name="button_label" maxlength="40" value="Shop now"></div><div class="field"><label>Button destination</label><input name="button_url" maxlength="1000" value="/shop" placeholder="/shop or https://…"></div><div class="field full"><label>Desktop image (JPG, PNG or WebP · max 8 MB)</label><input name="image_file" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">Upload a new image or keep the current image when editing.</small><div id="hero-desktop-preview" class="small muted"></div></div><div class="field full"><label>Mobile image (optional · max 8 MB)</label><input name="mobile_file" type="file" accept="image/jpeg,image/png,image/webp"><small class="muted">If omitted, the desktop image is used on phones.</small><div id="hero-mobile-preview" class="small muted"></div></div><div class="field"><label>Display order (lower appears first)</label><input name="sort_order" type="number" min="0" max="10000" step="1" value="0"></div><div class="field"><label>Publication status</label><select name="active"><option value="true">Published</option><option value="false">Unpublished</option></select></div><div class="field"><label>Start date (optional)</label><input name="starts_at" type="datetime-local"></div><div class="field"><label>End date (optional)</label><input name="ends_at" type="datetime-local"></div><div class="row full"><button class="btn primary" type="submit">Save hero banner</button><button class="btn light" type="button" id="hero-cancel-edit">Clear form</button></div><p class="muted small full">Recommended image: wide landscape (about 16:5), clear text-safe space, JPG/PNG/WebP. Uploads are stored in ShopMore&#39;s public image bucket; only administrators can upload or remove files.</p></form></section>';
  }
  async function loadHeroBanners() {
    var root = document.getElementById('hero-banner-list');
    if (root) root.textContent = 'Loading banners…';
    try {
      var data = await api('/api/admin/hero-banners', undefined, 'GET');
      rows = Array.isArray(data.banners) ? data.banners : [];
      renderRows();
    } catch (error) { if (root) root.textContent = error.message || 'Could not load hero banners'; }
  }
  function renderRows() {
    var root = document.getElementById('hero-banner-list');
    if (!root) return;
    root.innerHTML = rows.length ? rows.map(function (b) {
      return '<article class="product-row"><div class="thumb"><img src="' + escape(b.image_url) + '" alt="" loading="lazy"></div><div><strong>' + escape(b.title) + '</strong><div class="small muted">' + escape(b.eyebrow || '') + ' · Order ' + Number(b.sort_order || 0) + '</div><div class="small muted">' + (b.active ? 'Published' : 'Unpublished') + (b.ends_at ? ' · Ends ' + escape(new Date(b.ends_at).toLocaleString()) : '') + '</div></div><div class="row"><button class="btn light" type="button" data-hero-edit="' + escape(b.id) + '">Edit</button><button class="btn light" type="button" data-hero-toggle="' + escape(b.id) + '">' + (b.active ? 'Unpublish' : 'Publish') + '</button><button class="btn light" type="button" data-hero-delete="' + escape(b.id) + '">Delete</button></div></article>';
    }).join('') : '<p class="muted small">No homepage hero banners yet. Add the first one below.</p>';
  }
  function setForm(b) {
    var form = document.getElementById('hero-banner-form');
    if (!form) return;
    form.reset(); editing = b || null;
    ['id','eyebrow','badge_text','title','description','button_label','button_url','sort_order','active'].forEach(function (key) { if (form.elements[key]) form.elements[key].value = b ? (b[key] == null ? '' : String(b[key])) : (key === 'button_label' ? 'Shop now' : key === 'button_url' ? '/shop' : key === 'sort_order' ? '0' : key === 'active' ? 'true' : ''); });
    ['starts_at','ends_at'].forEach(function (key) { form.elements[key].value = b && b[key] ? new Date(b[key]).toISOString().slice(0,16) : ''; });
    document.getElementById('hero-form-title').textContent = b ? 'Edit hero banner' : 'Add a hero banner';
    document.getElementById('hero-desktop-preview').textContent = b ? 'Current image: ' + b.image_url : 'No image selected yet';
    document.getElementById('hero-mobile-preview').textContent = b && b.mobile_image_url ? 'Current image: ' + b.mobile_image_url : 'Uses desktop image on mobile';
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function upload(file, label) {
    if (!file) return '';
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) throw new Error(label + ' must be JPG, PNG or WebP and no larger than 8 MB.');
    var ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    var path = 'homepage/' + Date.now() + '-' + Math.random().toString(36).slice(2,10) + '.' + ext;
    var result = await sb.storage.from('hero-banners').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });
    if (result.error) throw result.error;
    return sb.storage.from('hero-banners').getPublicUrl(path).data.publicUrl;
  }
  async function save(event) {
    event.preventDefault();
    var form = event.currentTarget, f = new FormData(form), button = form.querySelector('[type=submit]');
    try {
      button.disabled = true; button.textContent = 'Saving banner…';
      var desktop = await upload(f.get('image_file'), 'Desktop image');
      var mobile = await upload(f.get('mobile_file'), 'Mobile image');
      var body = { eyebrow:f.get('eyebrow'), badge_text:f.get('badge_text'), title:f.get('title'), description:f.get('description'), button_label:f.get('button_label'), button_url:f.get('button_url'), image_url:desktop || (editing && editing.image_url) || '', mobile_image_url:mobile || (editing && editing.mobile_image_url) || '', sort_order:Number(f.get('sort_order') || 0), active:f.get('active') === 'true', starts_at:f.get('starts_at') ? new Date(f.get('starts_at')).toISOString() : null, ends_at:f.get('ends_at') ? new Date(f.get('ends_at')).toISOString() : null };
      if (!body.title.trim()) throw new Error('Enter a banner heading.');
      if (editing) { body.id = editing.id; await api('/api/admin/hero-banners', body, 'PATCH'); }
      else await api('/api/admin/hero-banners', body, 'POST');
      if (desktop && editing && editing.image_url) { /* Old images are intentionally retained until an explicit cleanup policy is added. */ }
      if (mobile && editing && editing.mobile_image_url) { /* Old images are intentionally retained until an explicit cleanup policy is added. */ }
      msg(editing ? 'Hero banner updated' : 'Hero banner created');
      setForm(null); await loadHeroBanners();
    } catch (error) { msg(error.message || 'Could not save hero banner'); }
    finally { button.disabled = false; button.textContent = 'Save hero banner'; }
  }
  function bind() {
    document.addEventListener('submit', function (event) { if (event.target && event.target.id === 'hero-banner-form') save(event); });
    document.addEventListener('click', async function (event) {
      var edit = event.target.closest('[data-hero-edit]'), toggle = event.target.closest('[data-hero-toggle]'), del = event.target.closest('[data-hero-delete]');
      if (edit) { var item = rows.find(function (x) { return x.id === edit.dataset.heroEdit; }); if (item) setForm(item); }
      if (toggle) { var item2 = rows.find(function (x) { return x.id === toggle.dataset.heroToggle; }); if (!item2) return; toggle.disabled = true; try { await api('/api/admin/hero-banners', { id:item2.id, active:!item2.active }, 'PATCH'); await loadHeroBanners(); msg(item2.active ? 'Hero banner unpublished' : 'Hero banner published'); } catch (error) { toggle.disabled = false; msg(error.message || 'Could not update banner'); } }
      if (del) { var item3 = rows.find(function (x) { return x.id === del.dataset.heroDelete; }); if (!item3 || !confirm('Permanently delete this homepage hero banner?')) return; del.disabled = true; try { await api('/api/admin/hero-banners', { id:item3.id }, 'DELETE'); rows = rows.filter(function (x) { return x.id !== item3.id; }); renderRows(); setForm(null); msg('Hero banner deleted'); } catch (error) { del.disabled = false; msg(error.message || 'Could not delete banner'); } }
      if (event.target.closest('#hero-refresh')) loadHeroBanners();
      if (event.target.closest('#hero-cancel-edit')) setForm(null);
    });
  }
  window.heroBannersView = heroBannersView;
  window.loadHeroBanners = loadHeroBanners;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once:true }); else bind();
})();
