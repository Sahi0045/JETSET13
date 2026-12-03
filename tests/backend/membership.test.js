import { describe, it, expect } from 'vitest';
import {
  getDiscountRate,
  isMembershipActive,
  getUserMembership,
} from '../../backend/config/membershipTiers.js';

const future = () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
const past = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

// Minimal chainable Supabase mock for the latest active pass:
// from('user_subscriptions').select().eq().eq().order().limit().maybeSingle()
function mockSupabase(row, error = null) {
  return {
    tables: [],
    filters: [],
    from(table) { this.tables.push(table); return this; },
    select() { return this; },
    eq(column, value) { this.filters.push([column, value]); return this; },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return Promise.resolve({ data: row, error }); },
  };
}

describe('backend membership tiers config', () => {
  it('mirrors the frontend discount rates', () => {
    expect(getDiscountRate('premium_monthly')).toBe(0.05);
    expect(getDiscountRate('premium_annual')).toBe(0.10);
    expect(getDiscountRate('free')).toBe(0);
  });

  it('computes active state correctly', () => {
    expect(isMembershipActive('premium_annual', future())).toBe(true);
    expect(isMembershipActive('premium_annual', past())).toBe(false);
    expect(isMembershipActive('free', future())).toBe(false);
  });
});

describe('getUserMembership — reads the active pass that ends last', () => {
  it('returns an active 10% membership for an annual subscriber', async () => {
    const end = future();
    const supabase = mockSupabase({ plan_type: 'premium_annual', end_date: end });
    const m = await getUserMembership(supabase, 'user-123');
    expect(m).toEqual({ tier: 'premium_annual', endDate: end, active: true, discountRate: 0.10 });
    expect(supabase.tables).toEqual(['user_subscriptions']);
    expect(supabase.filters).toEqual([['user_id', 'user-123'], ['status', 'active']]);
  });

  it('returns inactive (0%) for an expired subscription', async () => {
    const supabase = mockSupabase({ plan_type: 'premium_monthly', end_date: past() });
    const m = await getUserMembership(supabase, 'user-123');
    expect(m.active).toBe(false);
    expect(m.discountRate).toBe(0);
  });

  it('returns no membership when the user has no active pass', async () => {
    const supabase = mockSupabase(null);
    const m = await getUserMembership(supabase, 'user-123');
    expect(m).toEqual({ tier: null, endDate: null, active: false, discountRate: 0 });
  });

  it('fails safe (no discount) when the row cannot be read', async () => {
    const supabase = mockSupabase(null, { message: 'not found' });
    const m = await getUserMembership(supabase, 'user-123');
    expect(m).toEqual({ tier: null, endDate: null, active: false, discountRate: 0 });
  });

  it('fails safe when no supabase client or userId is provided', async () => {
    const none = { tier: null, endDate: null, active: false, discountRate: 0 };
    expect(await getUserMembership(null, 'u1')).toEqual(none);
    expect(await getUserMembership(mockSupabase({}), null)).toEqual(none);
  });
});
