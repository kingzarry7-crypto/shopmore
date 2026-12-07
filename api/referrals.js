const { json, requireUser, supa } = require('./_supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key]);
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

function statusFor(row, coupon, redeemed, now) {
  if (row.status === 'rewarded') {
    if (row.reward_coupon_id && redeemed.has(row.reward_coupon_id)) return 'coupon_used';
    if (coupon && coupon.ends_at && Date.parse(coupon.ends_at) <= now) return 'expired';
    return 'reward_earned';
  }
  if (row.status === 'rejected') return 'verification_rejected';
  if (row.status === 'awaiting_review') return 'awaiting_verification';
  return 'pending_verification';
}

function dateValue(value) {
  return value || null;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    const userId = encodeURIComponent(session.user.id);
    const detailId = queryValue(req, 'referralId').trim();
    if (detailId && !UUID_RE.test(detailId)) return json(res, 400, { error: 'Invalid referral reference' });

    const profileResponse = await supa('/rest/v1/profiles?id=eq.' + userId + '&select=referral_code', {}, true);
    if (!profileResponse.ok) throw new Error('Could not load your referral link');
    const profile = (await profileResponse.json())[0];
    if (!profile || !profile.referral_code) throw new Error('Your referral link is being prepared. Please try again shortly.');

    let referralPath = '/rest/v1/customer_referrals?select=id,referrer_id,referred_user_id,status,reward_coupon_id,reward_coupon_code,qualified_at,created_at,verification_submitted_at,verification_reviewed_at,verification_rejection_reason&referrer_id=eq.' + userId + '&order=created_at.desc&limit=100';
    if (detailId) referralPath += '&id=eq.' + encodeURIComponent(detailId);
    const referralsResponse = await supa(referralPath, {}, true);
    if (!referralsResponse.ok) throw new Error('Could not load referral progress');
    const referrals = await referralsResponse.json();

    if (detailId && !referrals.length) return json(res, 404, { error: 'Referral details were not found' });

    const referredIds = [...new Set(referrals.map(item => item.referred_user_id).filter(Boolean))];
    let referredProfiles = [];
    if (referredIds.length) {
      const profileFilter = 'in.(' + referredIds.join(',') + ')';
      const referredResponse = await supa('/rest/v1/profiles?select=id,full_name,created_at&id=' + profileFilter, {}, true);
      if (!referredResponse.ok) throw new Error('Could not load referral account details');
      referredProfiles = await referredResponse.json();
    }
    const profileById = new Map(referredProfiles.map(item => [item.id, item]));

    const couponIds = [...new Set(referrals.map(item => item.reward_coupon_id).filter(Boolean))];
    let coupons = [];
    let redemptions = [];
    if (couponIds.length) {
      const ids = 'in.(' + couponIds.join(',') + ')';
      const [couponResponse, redemptionResponse] = await Promise.all([
        supa('/rest/v1/discount_codes?select=id,active,ends_at&id=' + ids, {}, true),
        supa('/rest/v1/discount_redemptions?select=coupon_id&coupon_id=' + ids, {}, true)
      ]);
      if (!couponResponse.ok || !redemptionResponse.ok) throw new Error('Could not load referral coupon status');
      coupons = await couponResponse.json();
      redemptions = await redemptionResponse.json();
    }

    const couponById = new Map(coupons.map(item => [item.id, item]));
    const redeemed = new Set(redemptions.map(item => item.coupon_id));
    const now = Date.now();
    const progress = referrals.map(item => {
      const person = profileById.get(item.referred_user_id) || {};
      const coupon = item.reward_coupon_id ? couponById.get(item.reward_coupon_id) : null;
      return {
        id: item.id,
        name: String(person.full_name || 'ShopMore member').slice(0, 120),
        createdAt: item.created_at,
        registeredAt: dateValue(person.created_at),
        verificationSubmittedAt: dateValue(item.verification_submitted_at),
        verificationReviewedAt: dateValue(item.verification_reviewed_at),
        rejectionReason: item.status === 'rejected' ? String(item.verification_rejection_reason || '').slice(0, 500) : null,
        status: statusFor(item, coupon, redeemed, now),
        couponCode: item.reward_coupon_code || null
      };
    });

    const pendingCount = progress.filter(item => ['pending_verification', 'awaiting_verification'].includes(item.status)).length;
    const earnedCount = progress.filter(item => item.status === 'reward_earned').length;
    const approvedCount = progress.filter(item => ['reward_earned', 'coupon_used', 'expired'].includes(item.status)).length;
    const response = {
      referralCode: profile.referral_code,
      referralUrl: 'https://shopmore.best/?ref=' + encodeURIComponent(profile.referral_code),
      qualifiedCount: approvedCount,
      pendingCount,
      earnedCount,
      referrals: progress,
      rewards: progress.filter(item => item.couponCode).map(item => ({
        code: item.couponCode,
        status: item.status,
        qualifiedAt: item.verificationReviewedAt || item.createdAt
      }))
    };

    if (detailId) response.referral = progress[0];
    return json(res, 200, response);
  } catch (error) {
    return json(res, 500, { error: error.message || 'Referral information is unavailable' });
  }
};
