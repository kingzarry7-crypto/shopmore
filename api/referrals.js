const { json, requireUser, supa } = require('./_supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;
  try {
    const profileResponse = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(session.user.id) + '&select=referral_code', {}, true);
    if (!profileResponse.ok) throw new Error('Could not load your referral link');
    const profile = (await profileResponse.json())[0];
    if (!profile || !profile.referral_code) throw new Error('Your referral link is being prepared. Please try again shortly.');
    const referralsResponse = await supa('/rest/v1/customer_referrals?select=id,reward_coupon_code,qualified_at,created_at&referrer_id=eq.' + encodeURIComponent(session.user.id) + '&order=created_at.desc&limit=100', {}, true);
    if (!referralsResponse.ok) throw new Error('Could not load referral rewards');
    const referrals = await referralsResponse.json();
    return json(res, 200, {
      referralCode: profile.referral_code,
      referralUrl: 'https://shopmore.best/?ref=' + encodeURIComponent(profile.referral_code),
      qualifiedCount: referrals.length,
      rewards: referrals.filter(item => item.reward_coupon_code).map(item => ({
        code: item.reward_coupon_code,
        qualifiedAt: item.qualified_at
      }))
    });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Referral information is unavailable' });
  }
};
