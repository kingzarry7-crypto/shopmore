'use strict';

const PAGE_SIZE = 100;
const DELETE_BATCH_SIZE = 100;

async function listSupportAttachmentPaths(supa, conversationId) {
  const id = String(conversationId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error('Invalid support conversation ID.');
  }
  const files = [];
  async function walk(prefix) {
    let offset = 0;
    while (true) {
      const response = await supa('/storage/v1/object/list/support-attachments', {
        method: 'POST',
        body: JSON.stringify({
          prefix: prefix ? prefix + '/' : '',
          limit: PAGE_SIZE,
          offset,
          sortBy: { column: 'name', order: 'asc' }
        })
      }, true);
      if (!response.ok) throw new Error('Could not safely list support attachments.');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Unexpected support attachment listing response.');
      for (const entry of entries) {
        if (!entry || typeof entry.name !== 'string' || !entry.name ||
            entry.name === '.' || entry.name === '..' || entry.name.includes('/')) {
          throw new Error('Unexpected support attachment object name.');
        }
        if (entry.id === null && entry.metadata === null) {
          await walk(prefix ? prefix + '/' + entry.name : entry.name);
        } else {
          files.push((prefix ? prefix + '/' : '') + entry.name);
        }
      }
      if (entries.length < PAGE_SIZE) break;
      offset += entries.length;
    }
  }
  await walk(id);
  return files;
}

async function removeSupportAttachmentPaths(supa, paths) {
  const files = Array.isArray(paths) ? paths : [];
  for (let offset = 0; offset < files.length; offset += DELETE_BATCH_SIZE) {
    const batch = files.slice(offset, offset + DELETE_BATCH_SIZE);
    const response = await supa('/storage/v1/object/support-attachments', {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: batch })
    }, true);
    if (!response.ok) throw new Error('Could not completely remove support attachments.');
  }
}

module.exports = { listSupportAttachmentPaths, removeSupportAttachmentPaths };
