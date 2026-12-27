const { json, requireUser, supa, isConfiguredAdmin } = require('./_supabase');

const STORAGE_PAGE_SIZE = 100;

async function listStorageFiles(bucket, userPrefix) {
  const files = [];
  async function walk(prefix) {
    let offset = 0;
    while (true) {
      const response = await supa('/storage/v1/object/list/' + bucket, {
        method: 'POST',
        body: JSON.stringify({ prefix: prefix ? prefix + '/' : '', limit: STORAGE_PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } })
      }, true);
      if (!response.ok) throw new Error('Could not safely list account storage objects in ' + bucket + '.');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Unexpected storage listing response for ' + bucket + '.');
      for (const entry of entries) {
        if (!entry || typeof entry.name !== 'string' || !entry.name || entry.name === '.' || entry.name === '..' || entry.name.includes('/')) {
          throw new Error('Unexpected storage object name in ' + bucket + '.');
        }
        // Supabase Storage represents virtual folders with both id and metadata null.
        // A file with a missing metadata value must still be collected for deletion.
        if (entry.id === null && entry.metadata === null) {
          await walk(prefix ? prefix + '/' + entry.name : entry.name);
        } else {
          files.push((prefix ? prefix + '/' : '') + entry.name);
        }
      }
      if (entries.length < STORAGE_PAGE_SIZE) break;
      offset += entries.length;
    }
  }
  await walk(userPrefix);
  return files;
}

module.exports = async function handler(req, res) {
  // Authenticate before revealing which methods this protected endpoint supports.
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'DELETE') return json(res, 405, { error: 'Method not allowed' });
  const userId = session.user.id;
  if (isConfiguredAdmin(session.user.email)) return json(res, 403, { error: 'The configured ShopMore owner account cannot be deleted from the customer dashboard.' });
  let body = {};
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); }
  catch { return json(res, 400, { error: 'Invalid confirmation.' }); }
  if (body.confirmation !== 'DELETE') return json(res, 400, { error: 'Type DELETE to confirm account deletion.' }); 

  try {
    const active = await supa('/rest/v1/orders?user_id=eq.' + encodeURIComponent(userId) + '&status=in.(pending,paid,processing,shipped)&select=id,status&limit=1', {}, true);
    if (!active.ok) throw new Error('Could not verify your open orders. Please try again.');
    const openOrders = await active.json();
    if (openOrders.length) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });

    const seller = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(userId) + '&select=user_id&limit=1', {}, true);
    if (!seller.ok) throw new Error('Could not verify seller account data. Please try again.');
    if ((await seller.json()).length) return json(res, 409, { error: 'This account has an active seller profile or seller records. Please contact ShopMore support to close the seller account and protect its listings and commission history.' });

    const b2bOrders = await supa('/rest/v1/supplier_b2b_orders?buyer_user_id=eq.' + encodeURIComponent(userId) + '&select=id&limit=1', {}, true);
    if (!b2bOrders.ok) throw new Error('Could not verify B2B supplier order records. Please contact ShopMore support before deleting this account.');
    if ((await b2bOrders.json()).length) return json(res, 409, { error: 'This account has B2B supplier order records. Please contact ShopMore support to protect the order, payment and commission history before account deletion.' });

    const loyaltyRedemptions = await supa(
      '/rest/v1/shopmore_loyalty_redemptions?user_id=eq.' + encodeURIComponent(userId) +
      '&status=in.(pending,processing,shipped)&select=id,status&limit=1',
      {},
      true
    );
    if (!loyaltyRedemptions.ok) {
      const detail = await loyaltyRedemptions.text().catch(() => '');
      let code = '';
      try { code = JSON.parse(detail).code || ''; } catch {}
      const migrationNotInstalled = code === 'PGRST205' ||
        /(?:relation .*shopmore_loyalty_redemptions.*does not exist|Could not find the table .*shopmore_loyalty_redemptions)/i.test(detail);
      if (!migrationNotInstalled) {
        throw new Error('Could not verify your Points Mall rewards. Please try again.');
      }
    } else if ((await loyaltyRedemptions.json()).length) {
      return json(res, 409, { error: 'Your account cannot be deleted while a Points Mall reward is being prepared or delivered. Please wait until it is delivered or contact ShopMore support.' });
    }

    // Fully enumerate customer-owned storage before the irreversible database transaction.
    // Pagination and recursive traversal prevent orphaning objects beyond the first page or in nested folders.
    const storageCleanup = [];
    const avatarPaths = await listStorageFiles('profile-avatars', userId);
    if (avatarPaths.length) storageCleanup.push({ bucket: 'profile-avatars', prefixes: avatarPaths });
    const reviewPhotoPaths = await listStorageFiles('review-photos', userId);
    if (reviewPhotoPaths.length) storageCleanup.push({ bucket: 'review-photos', prefixes: reviewPhotoPaths });

    const conversationIds = [];
    for (let offset = 0; ; offset += 1000) {
      const conversations = await supa(
        '/rest/v1/support_conversations?user_id=eq.' + encodeURIComponent(userId) + '&select=id&order=id.asc&limit=1000&offset=' + offset,
        {}, true
      );
      if (!conversations.ok) throw new Error('Could not safely verify support attachment ownership.');
      const page = await conversations.json();
      if (!Array.isArray(page)) throw new Error('Unexpected support conversation listing response.');
      conversationIds.push(...page.map(conversation => conversation.id));
      if (page.length < 1000) break;
    }
    for (const conversationId of conversationIds) {
      const attachmentPaths = await listStorageFiles('support-attachments', String(conversationId));
      if (attachmentPaths.length) storageCleanup.push({ bucket: 'support-attachments', prefixes: attachmentPaths });
    }

    // One database transaction anonymises retained records and deletes the auth identity.
    const removed = await supa('/rest/v1/rpc/delete_shopmore_customer_account', {
      method: 'POST', body: JSON.stringify({ p_user_id: userId })
    }, true);
    if (!removed.ok) {
      const detail = await removed.text().catch(() => '');
      if (detail.includes('OPEN_ORDERS')) return json(res, 409, { error: 'Your account cannot be deleted while an order is pending, processing or being delivered. Please contact ShopMore support after the order is completed or cancelled.' });
      if (detail.includes('ADMIN_ACCOUNT_REQUIRES_SUPPORT')) return json(res, 409, { error: 'Administrator accounts cannot be deleted from the customer dashboard. Please contact ShopMore support.' });
      if (detail.includes('SELLER_ACCOUNT_REQUIRES_SUPPORT')) return json(res, 409, { error: 'Please contact ShopMore support to close your seller account and protect its listings and commission history.' });
      if (detail.includes('B2B_ORDERS_REQUIRE_SUPPORT')) return json(res, 409, { error: 'This account has B2B supplier order records. Please contact ShopMore support to protect the order, payment and commission history before account deletion.' });
      if (detail.includes('OPEN_LOYALTY_REDEMPTIONS')) return json(res, 409, { error: 'Your account cannot be deleted while a Points Mall reward is being prepared or delivered. Please wait until it is delivered or contact ShopMore support.' });
      throw new Error('Could not safely delete your account. ' + (detail || 'Please contact ShopMore support.'));
    }
    const cleanupFailures = [];
    for (const cleanup of storageCleanup) {
      try {
        for (let offset = 0; offset < cleanup.prefixes.length; offset += 100) {
          const batch = cleanup.prefixes.slice(offset, offset + 100);
          const removedObjects = await supa('/storage/v1/object/' + cleanup.bucket, {
            method: 'DELETE', body: JSON.stringify({ prefixes: batch })
          }, true);
          if (!removedObjects.ok) {
            cleanupFailures.push(cleanup.bucket);
            break;
          }
        }
      } catch (storageError) {
        console.warn('ShopMore account storage cleanup failed:', storageError);
        cleanupFailures.push(cleanup.bucket);
      }
    }
    if (cleanupFailures.length) {
      return json(res, 207, {
        ok: true,
        storage_cleanup_pending: true,
        message: 'Your ShopMore account has been deleted, but some uploaded files still need cleanup. Please contact support.',
        affected_storage: [...new Set(cleanupFailures)]
      });
    }
    return json(res, 200, { ok: true, message: 'ShopMore account deleted.' });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Account deletion failed.' });
  }
};
