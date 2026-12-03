// Single source of truth for membership on the backend.
// Mirror of frontend/src/config/membership.js — keep in sync.
//
// Membership is a prepaid pass (owner's decision, 2026-12-04): no automatic
// charge. The discount comes off the Jetsetters service fee only, never the
// airline fare. Checkout reads it here, so the page cannot claim it.

export const MEMBERSHIP_TIERS = {
  premium_monthly: { id: 'premium_monthly', label: '1-month pass', discountRate: 0.05, price: 9.99, months: 1 },
  premium_annual: { id: 'premium_annual', label: '12-month pass', discountRate: 0.10, price: 95, months: 12 },
};

export function getDiscountRate(tier) {
  return Object.hasOwn(MEMBERSHIP_TIERS, tier) ? MEMBERSHIP_TIERS[tier].discountRate : 0;
}

export function isPremiumTier(tier) {
  return Object.hasOwn(MEMBERSHIP_TIERS, tier);
}

export function isMembershipActive(tier, endDate) {
  if (!isPremiumTier(tier)) return false;
  if (!endDate) return true;
  const end = new Date(endDate);
  return Number.isFinite(end.getTime()) ? end.getTime() > Date.now() : true;
}

/**
 * A user's membership, from their paid passes (`user_subscriptions`, the
 * record checkout writes and the admin panel edits): the active pass that
 * ends last. Returns { tier, endDate, active, discountRate }. A read that
 * fails is no membership, so the full fee is charged rather than a discount
 * guessed.
 */
export async function getUserMembership(supabase, userId) {
  const none = { tier: null, endDate: null, active: false, discountRate: 0 };
  if (!supabase || !userId) return none;
  try {
    const { data, error } = await supabase
      .from('user_subscriptions')
      .select('plan_type, end_date')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('end_date', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return none;
    const active = isMembershipActive(data.plan_type, data.end_date);
    return {
      tier: data.plan_type || null,
      endDate: data.end_date || null,
      active,
      discountRate: active ? getDiscountRate(data.plan_type) : 0,
    };
  } catch {
    return none;
  }
}
