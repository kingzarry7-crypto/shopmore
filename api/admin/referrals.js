const { json, requireAdmin, supa } = require('../_supabase');
const { notifyUsers } = require('../_push');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUEUE_STATUSES = new Set(['pending', 'awaiting_review', 'rewarded', 'rejected']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key]);
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const requested = queryValue(req, 'status') || 'pending,awaiting_review';
    const statuses = requested === 'all' ? [...QUEUE_STATUSES] : requested.split(',').map(value => value.trim());
    if (!statuses.length || statuses.length > 4 || statuses.some(value => !QUEUE_STATUSES.has(value))) {
      return json(res, 400, { error: 'Choose valid referral statuses' });
    }
    try {
      const filter = statuses.map(value => '"' + value + '"').join(',');
      const response = await supa(
        '/rest/v1/customer_referrals?select=id,referrer_id,referred_user_id,referral_code,status,created_at,qualified_at,verification_submitted_at,verification_reviewed_at,verification_reviewed_by,verification_rejection_reason,reward_coupon_code,referred_coupon_code&status=in.(' +
          encodeURIComponent(filter) + ')&order=created_at.desc&limit=100',
        {},
        true
      );
      if (!response.ok) throw new Error('Could not load customer referral verification queue');
      const referrals = await response.json();
      if (!referrals.length) return json(res, 200, { referrals: [] });

      const profileIds = [...new Set(referrals.flatMap(row => [row.referrer_id, row.referred_user_id]).filter(id => UUID_RE.test(String(id))))];
      const profileFilter = 'in.(' + profileIds.join(',') + ')';
      const profilesResponse = await supa(
        '/rest/v1/profiles?select=id,full_name,email,created_at&id=' + profileFilter,
        {},
        true
      );
      if (!profilesResponse.ok) throw new Error('Could not load referral account names');
      const profiles = new Map((await profilesResponse.json()).map(row => [row.id, row]));

      return json(res, 200, {
        referrals: referrals.map(row => {
          const referred = profiles.get(row.referred_user_id) || {};
          const referrer = profiles.get(row.referrer_id) || {};
          return {
            id: row.id,
            status: row.status,
            referralCode: row.referral_code,
            createdAt: row.created_at,
            registeredAt: referred.created_at || row.created_at,
            verificationSubmittedAt: row.verification_submitted_at,
            verificationReviewedAt: row.verification_reviewed_at,
            verificationReviewedBy: row.verification_reviewed_by,
            rejectionReason: row.verification_rejection_reason || '',
            rewardCouponCode: row.reward_coupon_code || null,
            referredCouponCode: row.referred_coupon_code || null,
            referredUser: {
              id: row.referred_user_id,
              name: String(referred.full_name || 'ShopMore member').slice(0, 120),
              email: String(referred.email || '').slice(0, 200)
            },
            referrer: {
              id: row.referrer_id,
              name: String(referrer.full_name || 'ShopMore member').slice(0, 120),
              email: String(referrer.email || '').slice(0, 200)
            }
          };
        })
      });
    } catch (error) {
      console.error('ShopMore referral verification queue failed:', error.message);
      return json(res, 503, { error: error.message || 'Could not load referrals' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const referralId = String(body.referralId || '').trim();
    const decision = String(body.decision || '').trim();
    const reason = String(body.reason || '').trim();
    if (!UUID_RE.test(referralId)) return json(res, 400, { error: 'A valid referral record is required' });
    if (!['approve', 'reject'].includes(decision)) return json(res, 400, { error: 'Choose approve or reject' });
    if (decision === 'reject' && (reason.length < 5 || reason.length > 500)) {
      return json(res, 400, { error: 'Enter a rejection reason between 5 and 500 characters' });
    }
    if (reason.length > 500) return json(res, 400, { error: 'Reason must be 500 characters or fewer' });

    const response = await supa('/rest/v1/rpc/admin_review_customer_referral', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_referral_id: referralId,
        p_admin_id: admin.user.id,
        p_decision: decision,
        p_reason: reason
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      const status = /not found/i.test(detail) ? 404 : /already|must confirm|final decision|awaiting_review/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Referral review failed' });
    }
    const result = await response.json();
    if (decision === 'approve' && result && result.already_processed !== true) {
      const referrerId = result.referrer_id;
      const couponCode = result.reward_coupon_code;
      const friendCouponCode = result.referred_coupon_code;
      if (referrerId && UUID_RE.test(String(referrerId))) {
        try {
          const messages = [
            {
              user_id: referrerId,
              title: 'Your ShopMore referral reward is ready',
              body: 'Your referred friend has been approved. Your 10% discount reward is ' + String(couponCode || '') + '. It is saved in your account and ready to use.',
              created_by: admin.user.id
            },
            {
              user_id: result.referred_user_id,
              title: 'Your ShopMore welcome discount is ready',
              body: 'Your ShopMore account is approved. Use your personal 10% first-order discount code ' + String(friendCouponCode || '') + ' within 30 days. It can only be used from your account.',
              created_by: admin.user.id
            }
          ].filter(message => UUID_RE.test(String(message.user_id || '')));
          const inboxResponse = await supa('/rest/v1/messages', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify(messages)
          }, true);
          if (!inboxResponse.ok) throw new Error('Inbox message insert failed (' + inboxResponse.status + ')');
        } catch (notificationError) {
          console.warn('ShopMore referral reward inbox notification failed:', notificationError.message);
        }
        try {
          const recipients = [referrerId, result.referred_user_id].filter(id => UUID_RE.test(String(id || '')));
          await notifyUsers(recipients, {
            title: 'Your ShopMore referral reward is ready',
            body: 'Your referral was approved. Your personal 10% discount is ready in your ShopMore Inbox.',
            tag: 'shopmore-referral-reward-' + referralId,
            url: '/#/account/inbox'
          });
        } catch (notificationError) {
          console.warn('ShopMore referral reward push notification failed:', notificationError.message);
        }
      }
    }
    return json(res, 200, { result });
  } catch (error) {
    console.error('ShopMore referral review failed:', error.message);
    return json(res, 400, { error: error.message || 'Referral review failed' });
  }
};
