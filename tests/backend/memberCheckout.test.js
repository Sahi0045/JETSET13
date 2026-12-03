import { beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyFlightCharge } from '../../backend/services/flightCheckout.service.js';

/**
 * Checkout takes a member's discount off the service fee, reading the
 * membership itself. A page cannot claim a discount the server does not
 * give, and a lapsed member is charged the full fee.
 */
const offer = {
  id: '1',
  itineraries: [{ segments: [{ carrierCode: 'DL', number: '713', departure: { iataCode: 'JFK', at: '2026-11-03T08:00:00' }, arrival: { iataCode: 'LAX', at: '2026-11-03T11:05:00' } }] }],
  price: { total: '120.00', currency: 'USD' },
  travelerPricings: [{ travelerId: '1', travelerType: 'ADULT' }],
};
const traveller = { firstName: 'Asha', lastName: 'Rao', gender: 'female', dateOfBirth: '1990-01-01', type: 'ADULT' };
const bookingData = { originalOffer: offer, passengerData: [traveller] };

const rows = {};
const membershipReadFor = [];

const clientFor = () => ({
  from: vi.fn((table) => {
    const chain = {};
    for (const op of ['select', 'order', 'limit']) chain[op] = vi.fn(() => chain);
    chain.eq = vi.fn((column, value) => {
      if (table === 'user_subscriptions' && column === 'user_id') membershipReadFor.push(value);
      return chain;
    });
    chain.single = vi.fn(async () => ({ data: rows[table] ?? null, error: null }));
    chain.maybeSingle = vi.fn(async () => ({ data: rows[table] ?? null, error: null }));
    return chain;
  }),
});

const priceOffer = vi.fn(async () => ({
  price: { total: '120.00', grandTotal: '120.00', currency: 'USD', base: '100.00' },
  _ama: { bookingEnabled: true, international: false },
}));

const verify = (over = {}) => verifyFlightCharge({ client: clientFor(), bookingData, userId: 'u1', priceOffer, ...over });

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();

beforeEach(() => {
  for (const key of Object.keys(rows)) delete rows[key];
  membershipReadFor.length = 0;
  // $25 per traveller + 5% of the $120 fare = $31 service fee.
  rows.price_settings = { settings: { flight_taxes_fees: 25, flight_taxes_fees_percentage: 5 } };
});

describe('a member at checkout', () => {
  it('charges an annual member 10% less service fee, read from their own account', async () => {
    rows.user_subscriptions = { plan_type: 'premium_annual', end_date: inDays(200) };
    const verdict = await verify({ amount: 147.9 });

    expect(verdict.ok).toBe(true);
    expect(membershipReadFor).toEqual(['u1']);
    expect(verdict.charge).toMatchObject({ fare: 120, serviceFeeBeforeMember: 31, memberDiscount: 3.1, serviceFee: 27.9, total: 147.9 });
  });

  it('refuses a member page that left the discount out, with the lower total', async () => {
    rows.user_subscriptions = { plan_type: 'premium_monthly', end_date: inDays(20) };
    const verdict = await verify({ amount: 151 });

    expect(verdict).toMatchObject({ ok: false, code: 'PRICE_CHANGED' });
    expect(verdict.charge.total).toBe(149.45);
  });

  it('charges a lapsed member the full fee', async () => {
    rows.user_subscriptions = { plan_type: 'premium_annual', end_date: inDays(-1) };
    const verdict = await verify({ amount: 151 });

    expect(verdict.ok).toBe(true);
    expect(verdict.charge.memberDiscount).toBe(0);
  });

  it('never gives a discount a guest page asks for', async () => {
    rows.user_subscriptions = { plan_type: 'premium_annual', end_date: inDays(200) };
    const verdict = await verify({ amount: 147.9, userId: null });

    expect(verdict).toMatchObject({ ok: false, code: 'PRICE_CHANGED' });
    expect(verdict.charge.total).toBe(151);
    expect(membershipReadFor).toEqual([]);
  });
});
