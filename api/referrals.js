const { json, requireUser, supa } = require('./_supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;
  try {
    const userId = encodeURIComponent(session.user.id);
    const profileResponse = await supa('/rest/v1/profiles?id=eq.' + userId + '&select=referral_code', {}, true);
    if (!profileResponse.ok) throw new Error('Could not load your referral link');
    const profile = (await profileResponse.json())[0];
    if (!profile || !profile.referral_code) throw new Error('Your referral link is being prepared. Please try again shortly.');

    const referralsResponse = await supa('/rest/v1/customer_referrals?select=id,status,reward_coupon_id,reward_coupon_code,qualified_at,created_at&referrer_id=eq.' + userId + '&order=created_at.desc&limit=100', {}, true);
    if (!referralsResponse.ok) throw new Error('Could not load referral progress');
    const referrals = await referralsResponse.json();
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
      let status = item.status === 'rewarded' ? 'reward_earned' : 'pending_verification';
      const coupon = item.reward_coupon_id ? couponById.get(item.reward_coupon_id) : null;
      if (item.reward_coupon_id && redeemed.has(item.reward_coupon_id)) status = 'coupon_used';
      else if (coupon && coupon.ends_at && Date.parse(coupon.ends_at) <= now) status = 'expired';
      return {
        status,
        createdAt: item.created_at,
        qualifiedAt: item.qualified_at,
        couponCode: item.reward_coupon_code || null
      };
    });
    return json(res, 200, {
      referralCode: profile.referral_code,
      referralUrl: 'https://shopmore.best/?ref=' + encodeURIComponent(profile.referral_code),
      qualifiedCount: progress.filter(item => item.status !== 'pending_verification').length,
      pendingCount: progress.filter(item => item.status === 'pending_verification').length,
      earnedCount: progress.filter(item => item.status === 'reward_earned').length,
      referrals: progress,
      rewards: progress.filter(item => item.couponCode).map(item => ({
        code: item.couponCode,
        status: item.status,
        qualifiedAt: item.qualifiedAt
      }))
    });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Referral information is unavailable' });
  }
};
