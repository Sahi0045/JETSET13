import { describe, expect, it } from 'vitest';
import { addMonths, membershipEndAfter, paidOnArcOrder, planFor } from '../../backend/services/membership.service.js';

/**
 * Membership is a prepaid pass - the owner's decision of 2026-12-04: 1 month
 * for $9.99 or 12 months for $95, no automatic charge. The server sets the
 * price, and a pass bought while one is running starts when it ends.
 */
describe('the passes', () => {
  it('prices and lengths come from the server, not the page', () => {
    expect(planFor('premium_monthly')).toMatchObject({ price: 9.99, months: 1, discountRate: 0.05 });
    expect(planFor('premium_annual')).toMatchObject({ price: 95, months: 12, discountRate: 0.1 });
    expect(planFor('free')).toBeNull();
    expect(planFor('__proto__')).toBeNull();
  });
});

describe('when a pass ends', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  it('runs from now for a new member', () => {
    expect(membershipEndAfter({ now, currentEnd: null, months: 1 })).toBe('2027-01-04T10:00:00.000Z');
    expect(membershipEndAfter({ now, currentEnd: null, months: 12 })).toBe('2027-12-04T10:00:00.000Z');
  });

  it('runs from now when the last pass has already ended', () => {
    expect(membershipEndAfter({ now, currentEnd: '2026-07-28T09:36:00Z', months: 1 })).toBe('2027-01-04T10:00:00.000Z');
  });

  it('adds to the end of a pass that is still running, so early renewal loses nothing', () => {
    expect(membershipEndAfter({ now, currentEnd: '2026-12-20T00:00:00Z', months: 12 })).toBe('2027-12-20T00:00:00.000Z');
  });

  it('ends on the last day of a shorter month rather than spilling over', () => {
    expect(addMonths(new Date('2027-01-31T12:00:00Z'), 1)).toBe('2027-02-28T12:00:00.000Z');
    expect(addMonths(new Date('2028-01-31T12:00:00Z'), 1)).toBe('2028-02-29T12:00:00.000Z');
  });
});

describe('what an ARC order actually paid', () => {
  const pay = (amount, result = 'SUCCESS', type = 'PAYMENT') => ({ result, transaction: { type, amount } });

  it('counts successful payments less refunds', () => {
    expect(paidOnArcOrder({ status: 'CAPTURED', currency: 'USD', transaction: [pay(95)] })).toBe(95);
    expect(paidOnArcOrder({ currency: 'USD', transaction: [pay(95), pay(95, 'SUCCESS', 'REFUND')] })).toBe(0);
    expect(paidOnArcOrder({ currency: 'USD', transaction: [pay(95, 'FAILURE')] })).toBe(0);
  });

  it('reads a voided order as nothing paid', () => {
    expect(paidOnArcOrder({ status: 'CANCELLED', currency: 'USD', transaction: [pay(95)] })).toBe(0);
  });

  it('reads an order in another currency as nothing paid', () => {
    expect(paidOnArcOrder({ status: 'CAPTURED', currency: 'INR', transaction: [pay(95)] })).toBe(0);
  });
});
