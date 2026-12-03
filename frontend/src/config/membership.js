// Single source of truth for membership on the site.
// Keep in sync with backend/config/membershipTiers.js, which checkout and the
// payment use: the server's price and discount are the ones that count.
//
// Membership is a prepaid pass (owner's decision, 2026-12-04): one payment,
// no automatic renewal. The discount comes off the Jetsetters service fee on
// flight bookings only, never the airline fare.

export const MEMBER_PERKS = ['Priority support on your bookings', 'Member-only deals by email'];

export const MEMBERSHIP_TIERS = {
  premium_monthly: {
    id: 'premium_monthly',
    label: '1-month pass',
    shortLabel: 'Member',
    price: 9.99,
    months: 1,
    discountRate: 0.05,
    perks: ['5% off the Jetsetters service fee on every flight', ...MEMBER_PERKS],
  },
  premium_annual: {
    id: 'premium_annual',
    label: '12-month pass',
    shortLabel: 'Member',
    price: 95,
    months: 12,
    discountRate: 0.10,
    perks: ['10% off the Jetsetters service fee on every flight', ...MEMBER_PERKS],
  },
};

const tierOf = (tier) => (Object.hasOwn(MEMBERSHIP_TIERS, tier) ? MEMBERSHIP_TIERS[tier] : null);

/** Returns the discount rate (0..1) for a tier, 0 if none/unknown. */
export function getDiscountRate(tier) {
  return tierOf(tier)?.discountRate || 0;
}

/** Whether a tier string represents a paid membership pass. */
export function isPremiumTier(tier) {
  return Boolean(tierOf(tier));
}

/** A membership is active only if it's a paid pass and not expired. */
export function isMembershipActive(tier, endDate) {
  if (!isPremiumTier(tier)) return false;
  if (!endDate) return true;
  const end = new Date(endDate);
  return Number.isFinite(end.getTime()) ? end.getTime() > Date.now() : true;
}

/** The member discount on a service fee, in dollars. */
export function memberDiscountAmount(serviceFee, tier, endDate) {
  if (!isMembershipActive(tier, endDate)) return 0;
  const amt = (Number(serviceFee) || 0) * getDiscountRate(tier);
  return Math.max(0, Math.round(amt * 100) / 100);
}
