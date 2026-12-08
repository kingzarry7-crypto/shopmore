'use strict';

const EXTENSION_MIME = Object.freeze({
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
});

function validSupportAttachmentPath(conversationId, value, type) {
  const id = String(conversationId || '');
  const path = String(value || '');
  if (!id || !path.startsWith(id + '/')) return false;
  const filename = path.slice(id.length + 1);
  const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png|webp)$/i.exec(filename);
  return Boolean(match && EXTENSION_MIME[match[2].toLowerCase()] === String(type || '').toLowerCase());
}

function normalizeSupportAttachments(conversationId, attachments, supabaseUrl) {
  if (!Array.isArray(attachments)) return [];
  if (attachments.length > 4) throw new Error('Attach no more than four images to one support message');
  const base = new URL(String(supabaseUrl || ''));
  return attachments.map((attachment) => {
    if (!attachment || typeof attachment !== 'object' || Array.isArray(attachment)) {
      throw new Error('A support attachment is invalid. Please upload it again.');
    }
    const path = String(attachment.path || '');
    const type = String(attachment.type || '').toLowerCase();
    if (!validSupportAttachmentPath(conversationId, path, type)) {
      throw new Error('A support attachment is invalid. Please upload it again.');
    }
    let signed;
    try { signed = new URL(String(attachment.url || '')); } catch (_) {
      throw new Error('A support attachment preview is invalid. Please upload it again.');
    }
    const expectedPath = '/storage/v1/object/sign/support-attachments/' +
      path.split('/').map(encodeURIComponent).join('/');
    if (signed.origin !== base.origin || signed.protocol !== base.protocol ||
        signed.pathname !== expectedPath || !signed.searchParams.has('token')) {
      throw new Error('A support attachment preview is invalid. Please upload it again.');
    }
    const name = String(attachment.name || 'Image')
      .replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || 'Image';
    return { name, type, path, url: signed.toString() };
  });
}

module.exports = { normalizeSupportAttachments, validSupportAttachmentPath };
