import { describe, expect, it } from 'vitest';
import { computeFlightCharge } from '../../shared/flightCharge.js';

/**
 * A member's discount comes off the Jetsetters service fee only - the owner's
 * decision of 2026-12-04. It never touches the airline fare, so Jetsetters
 * never pays an airline out of its own pocket.
 *
 * `serviceFee` is what the customer pays for the fee after the member discount,
 * so every reader that adds fare + serviceFee - coupon - coins still reaches the
 * total; `serviceFeeBeforeMember` and `memberDiscount` are there to show it.
 */
const config = { flight_taxes_fees: 25, flight_taxes_fees_percentage: 5 };

describe('the member discount on the service fee', () => {
  it('takes 10% off the service fee for an annual member and nothing off the fare', () => {
    const charge = computeFlightCharge({ fareTotal: 700, travellerTypes: ['ADULT'], config, memberRate: 0.1 });

    expect(charge.fare).toBe(700);
    expect(charge.serviceFeeBeforeMember).toBe(60);
    expect(charge.memberRate).toBe(0.1);
    expect(charge.memberDiscount).toBe(6);
    expect(charge.serviceFee).toBe(54);
    expect(charge.total).toBe(754);
  });

  it('rounds the discount to the cent', () => {
    const charge = computeFlightCharge({ fareTotal: 333.33, travellerTypes: ['ADULT', 'CHILD'], config, memberRate: 0.05 });

    expect(charge.serviceFeeBeforeMember).toBe(66.67);
    expect(charge.memberDiscount).toBe(3.33);
    expect(charge.serviceFee).toBe(63.34);
    expect(charge.total).toBe(396.67);
  });

  it('charges a non-member exactly what it charged before', () => {
    const before = computeFlightCharge({ fareTotal: 700, travellerTypes: ['ADULT'], config });
    const zero = computeFlightCharge({ fareTotal: 700, travellerTypes: ['ADULT'], config, memberRate: 0 });

    expect(before.memberDiscount).toBe(0);
    expect(before.serviceFee).toBe(60);
    expect(before.total).toBe(760);
    expect(zero).toEqual(before);
  });

  it('ignores a rate that is not between 0 and 1', () => {
    for (const memberRate of [-0.1, 1.5, 'ten', null, Number.NaN]) {
      expect(computeFlightCharge({ fareTotal: 700, travellerTypes: ['ADULT'], config, memberRate }).memberDiscount).toBe(0);
    }
  });

  it('applies a coupon to the fare and the member discount to the fee, both', () => {
    const charge = computeFlightCharge({ fareTotal: 700, travellerTypes: ['ADULT'], config, memberRate: 0.1, discount: 70 });

    expect(charge.discount).toBe(70);
    expect(charge.memberDiscount).toBe(6);
    expect(charge.total).toBe(684);
  });

  it('keeps fare + service fee - coupon - coins equal to the total', () => {
    const charge = computeFlightCharge({ fareTotal: 512.4, travellerTypes: ['ADULT', 'ADULT'], config, memberRate: 0.1, discount: 20, walletAmount: 3 });

    expect(charge.fare + charge.serviceFee - charge.discount - charge.walletAmount).toBeCloseTo(charge.total, 2);
  });
});
