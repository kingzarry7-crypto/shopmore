(function () {
  'use strict';
  if (window.__shopMoreVisualScanner) return;
  window.__shopMoreVisualScanner = true;

  const MAX_FILES = 4;
  const files = [];
  let busy = false;
  let objectUrls = [];

  const overlay = document.createElement('div');
  overlay.className = 'smvs-overlay';
  overlay.hidden = true;
  overlay.innerHTML = [
    '<section class="smvs-dialog" role="dialog" aria-modal="true" aria-labelledby="smvs-title">',
      '<div class="smvs-head"><div><div class="smvs-kicker">SHOPMORE VISUAL SEARCH</div><h2 class="smvs-title" id="smvs-title">Find it with a picture</h2></div><button class="smvs-close" type="button" data-smvs-close aria-label="Close scanner">×</button></div>',
      '<p class="smvs-intro">Take a photo of the product or add pictures from your gallery. We’ll compare it with products in the ShopMore store.</p>',
      '<div class="smvs-actions">',
        '<button class="smvs-pick" type="button" data-smvs-camera><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h3l1.4-2h7.2l1.4 2h3A1.5 1.5 0 0 1 21.5 9v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"/><circle cx="12" cy="13.5" r="3.5"/></svg>Open camera<small>Take a new product photo</small></button>',
        '<button class="smvs-pick" type="button" data-smvs-gallery><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>Add images<small>Choose up to 4 pictures</small></button>',
      '</div>',
      '<input class="smvs-files" id="smvs-camera-input" type="file" accept="image/*" capture="environment">',
      '<input class="smvs-files" id="smvs-gallery-input" type="file" accept="image/*" multiple>',
      '<div class="smvs-preview" id="smvs-preview" aria-live="polite"></div>',
      '<textarea class="smvs-note" id="smvs-note" maxlength="300" placeholder="Optional: describe the item, brand, colour or model"></textarea>',
      '<button class="smvs-primary" type="button" data-smvs-scan disabled>Scan product</button>',
      '<p class="smvs-status" id="smvs-status" role="status" aria-live="polite">Add a product photo to begin.</p>',
      '<div class="smvs-results" id="smvs-results"></div>',
      '<div id="smvs-request" class="smvs-request" hidden><h3>Can’t find this product?</h3><p>Send the picture to our team. We’ll review your request and check whether we can add the item to ShopMore.</p><button class="smvs-primary" type="button" data-smvs-request>Send picture to ShopMore</button></div>',
    '</section>'
  ].join('');
  document.body.appendChild(overlay);

  const cameraInput = overlay.querySelector('#smvs-camera-input');
  const galleryInput = overlay.querySelector('#smvs-gallery-input');
  const preview = overlay.querySelector('#smvs-preview');
  const note = overlay.querySelector('#smvs-note');
  const scanButton = overlay.querySelector('[data-smvs-scan]');
  const status = overlay.querySelector('#smvs-status');
  const results = overlay.querySelector('#smvs-results');
  const requestPanel = overlay.querySelector('#smvs-request');

  function setStatus(message) { status.textContent = message; }
  function clearUrls() {
    objectUrls.forEach(url => URL.revokeObjectURL(url));
    objectUrls = [];
  }
  function reset() {
    files.splice(0, files.length);
    clearUrls();
    preview.replaceChildren();
    results.replaceChildren();
    requestPanel.hidden = true;
    note.value = '';
    cameraInput.value = '';
    galleryInput.value = '';
    scanButton.disabled = true;
    scanButton.textContent = 'Scan product';
    setStatus('Add a product photo to begin.');
  }
  function open() {
    reset();
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    overlay.querySelector('[data-smvs-close]').focus();
  }
  function close() {
    if (busy) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    reset();
  }
  function previewFiles() {
    clearUrls();
    preview.replaceChildren();
    files.forEach((file, index) => {
      const url = URL.createObjectURL(file);
      objectUrls.push(url);
      const item = document.createElement('div');
      item.className = 'smvs-preview-item';
      const img = document.createElement('img');
      img.src = url;
      img.alt = 'Selected product image ' + (index + 1);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'smvs-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove image ' + (index + 1));
      remove.addEventListener('click', () => {
        files.splice(index, 1);
        previewFiles();
        scanButton.disabled = files.length === 0 || busy;
        setStatus(files.length ? files.length + ' image(s) ready to scan.' : 'Add a product photo to begin.');
      });
      item.append(img, remove);
      preview.appendChild(item);
    });
    scanButton.disabled = files.length === 0 || busy;
    setStatus(files.length + ' image(s) selected. The first image will be used for visual matching.');
  }
  function addFiles(list) {
    const incoming = Array.from(list || []);
    for (const file of incoming) {
      if (!String(file.type || '').startsWith('image/')) continue;
      if (files.length >= MAX_FILES) break;
      if (!files.some(existing => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified)) files.push(file);
    }
    if (!files.length && incoming.length) setStatus('Please choose a supported image from your camera or gallery.');
    else if (incoming.length > MAX_FILES) setStatus('You can add up to four images.');
    previewFiles();
  }
  function imageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const sourceUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        try {
          const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d', { alpha: false });
          context.fillStyle = '#fff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(blob => {
            URL.revokeObjectURL(sourceUrl);
            if (!blob) return reject(new Error('Could not process this image. Try another photo.'));
            if (blob.size > 2.8 * 1024 * 1024) return reject(new Error('This image is too large. Choose a smaller picture.'));
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Could not read this image.'));
            reader.readAsDataURL(blob);
          }, 'image/jpeg', 0.82);
        } catch (error) {
          URL.revokeObjectURL(sourceUrl);
          reject(new Error('This image could not be processed. Try a JPG or PNG photo.'));
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(sourceUrl);
        reject(new Error('This image format is not supported by your browser. Please use JPG or PNG.'));
      };
      image.src = sourceUrl;
    });
  }
  async function postJson(url, body) {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'ShopMore could not complete this request.');
    return payload;
  }
  function money(value) {
    return '₦' + Number(value || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 });
  }
  function showMatches(matches) {
    results.replaceChildren();
    matches.forEach(product => {
      const row = document.createElement('article');
      row.className = 'smvs-result';
      const image = document.createElement('img');
      image.src = product.image_url || '/assets/shop-more-mark.svg';
      image.alt = product.title || 'ShopMore product';
      image.loading = 'lazy';
      const copy = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'smvs-result-title';
      title.textContent = product.title || 'ShopMore product';
      const meta = document.createElement('div');
      meta.className = 'smvs-result-meta';
      meta.textContent = (product.category || 'Product') + ' · ' + (Number(product.stock) > 0 ? 'In stock' : 'Currently out of stock');
      const price = document.createElement('div');
      price.className = 'smvs-result-price';
      price.textContent = money(product.price);
      copy.append(title, meta, price);
      const link = document.createElement('a');
      link.className = 'smvs-result-link';
      link.textContent = 'View product';
      link.href = product.slug ? '/product/' + encodeURIComponent(product.slug) : '#/product/' + encodeURIComponent(product.id);
      row.append(image, copy, link);
      results.appendChild(row);
    });
  }
  async function scan() {
    if (busy || !files.length) return;
    busy = true;
    scanButton.disabled = true;
    scanButton.textContent = 'Scanning…';
    requestPanel.hidden = true;
    results.replaceChildren();
    try {
      setStatus('Preparing your photo…');
      const image = await imageToDataUrl(files[0]);
      setStatus('Searching the ShopMore catalogue…');
      const payload = await postJson('/api/visual-search', { image, note: note.value.trim() });
      const matches = Array.isArray(payload.matches) ? payload.matches : [];
      if (matches.length) {
        showMatches(matches);
        setStatus('We found ' + matches.length + ' possible match(es). Check the pictures, prices and stock status.');
      } else {
        setStatus('We couldn’t find a close match in the current ShopMore catalogue.');
        requestPanel.hidden = false;
      }
    } catch (error) {
      setStatus(error.message + ' You can still send the picture to our team below.');
      requestPanel.hidden = false;
    } finally {
      busy = false;
      scanButton.disabled = files.length === 0;
      scanButton.textContent = 'Scan product';
      const requestButton = overlay.querySelector('[data-smvs-request]');
      if (requestButton) requestButton.disabled = false;
    }
  }
  async function sendProductRequest() {
    if (busy || !files.length) return;
    busy = true;
    const button = overlay.querySelector('[data-smvs-request]');
    if (button) button.disabled = true;
    scanButton.disabled = true;
    let conversation = null;
    const attachments = [];
    try {
      setStatus('Preparing your product request…');
      conversation = await postJson('/api/support/chat', {
        action: 'start',
        name: 'ShopMore product request',
        subject: 'Product request from visual scanner'
      });
      if (!conversation.conversationId) throw new Error('Could not open a secure support request.');
      for (let index = 0; index < files.length; index += 1) {
        setStatus('Uploading product photo ' + (index + 1) + ' of ' + files.length + '…');
        const data = await imageToDataUrl(files[index]);
        const uploaded = await postJson('/api/support/attachment', {
          conversationId: conversation.conversationId,
          guestToken: conversation.guestToken || '',
          name: files[index].name || 'ShopMore product photo ' + (index + 1),
          type: 'image/jpeg',
          data
        });
        if (uploaded.attachment) attachments.push(uploaded.attachment);
      }
      const description = note.value.trim();
      const message = 'New product request from the ShopMore visual scanner.' +
        (description ? '\\nCustomer description: ' + description : '') +
        '\\nPlease review the attached product photo(s) and check whether this item can be added to the store.';
      await postJson('/api/support/chat', {
        action: 'send',
        conversationId: conversation.conversationId,
        guestToken: conversation.guestToken || '',
        message,
        attachments
      });
      await postJson('/api/support/chat', {
        action: 'escalate',
        conversationId: conversation.conversationId,
        guestToken: conversation.guestToken || '',
        message: 'New product request submitted through the visual product scanner. Please review the attached image(s).' +
          (description ? ' Customer description: ' + description : '')
      });
      results.replaceChildren();
      requestPanel.hidden = true;
      preview.replaceChildren();
      setStatus('');
      const success = document.createElement('div');
      success.className = 'smvs-success';
      const heading = document.createElement('strong');
      heading.textContent = 'Your product request has been sent!';
      const detail = document.createElement('p');
      detail.textContent = 'Our ShopMore team has received your picture(s). We’ll review the item and check whether we can add it to the store.';
      success.append(heading, detail);
      results.appendChild(success);
    } catch (error) {
      if (conversation && conversation.conversationId && attachments.length) {
        try {
          await postJson('/api/support/chat', {
            action: 'cleanup_unattached',
            conversationId: conversation.conversationId,
            guestToken: conversation.guestToken || '',
            attachments
          });
        } catch (cleanupError) {
          console.warn('ShopMore could not clean up unlinked visual-search uploads:', cleanupError);
        }
      }
      setStatus(error.message || 'Your request could not be sent. Please try again.');
      if (button) button.disabled = false;
    } finally {
      busy = false;
      scanButton.disabled = files.length === 0;
    }
  }

  document.addEventListener('click', event => {
    const scanTrigger = event.target.closest && event.target.closest('#shopmore-visual-scan');
    if (scanTrigger) { event.preventDefault(); open(); return; }
    if (event.target.closest && event.target.closest('[data-smvs-camera]')) { cameraInput.click(); return; }
    if (event.target.closest && event.target.closest('[data-smvs-gallery]')) { galleryInput.click(); return; }
    if (event.target.closest && event.target.closest('[data-smvs-close]')) { close(); return; }
    if (event.target.closest && event.target.closest('[data-smvs-scan]')) { scan(); return; }
    if (event.target.closest && event.target.closest('[data-smvs-request]')) { sendProductRequest(); return; }
    if (event.target === overlay) close();
  });
  cameraInput.addEventListener('change', () => { addFiles(cameraInput.files); cameraInput.value = ''; });
  galleryInput.addEventListener('change', () => { addFiles(galleryInput.files); galleryInput.value = ''; });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !overlay.hidden) close();
  });
})();