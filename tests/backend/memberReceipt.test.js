import { describe, expect, it } from 'vitest';
import { fareBreakdownOf, toClientBooking } from '../../backend/routes/flight.routes.js';
import { bookingChargeLines } from '../../frontend/src/utils/bookingCharge';
import { buildTicketPdf } from '../../backend/services/ticketPdf.js';

/**
 * A member's discount on the service fee is on every receipt of the booking:
 * the bookings API, the confirmation page and the e-ticket show the full
 * platform fee and the member discount under it, and still add up to what
 * was charged.
 */
const memberCharge = {
  fare: 120, passengers: 1, seatedPassengers: 1, fixedFee: 25, percentage: 5, percentageFee: 6,
  serviceFeeBeforeMember: 31, memberRate: 0.1, memberDiscount: 3.1, serviceFee: 27.9,
  subtotal: 147.9, discount: 0, walletAmount: 0, walletCoins: 0, total: 147.9,
  pricedFare: { total: 120, base: 100, currency: 'USD' },
};

const row = (charge) => ({
  id: 'b1', travel_type: 'flight', booking_reference: 'FLT1', status: 'pending_ticketing', payment_status: 'paid', total_amount: charge.total,
  booking_details: { pnr: 'ABC123', verified_charge: charge },
});

describe('a member booking on the receipts', () => {
  it('sends the member discount with the net fee from the bookings API', () => {
    expect(toClientBooking(row(memberCharge)).chargeBreakdown).toMatchObject({ fare: 120, serviceFee: 27.9, memberDiscount: 3.1, total: 147.9 });
  });

  it('sends no member discount for a booking without one', () => {
    const { memberDiscount, serviceFeeBeforeMember, memberRate, ...plain } = memberCharge;
    expect(toClientBooking(row({ ...plain, serviceFee: 31, total: 151 })).chargeBreakdown).not.toHaveProperty('memberDiscount');
  });

  it('keeps the member discount on the stored fare breakdown', () => {
    expect(fareBreakdownOf(memberCharge)).toMatchObject({ serviceFee: 27.9, memberDiscount: 3.1, totalAmount: 147.9 });
  });

  it('shows the full platform fee and the member discount on the confirmation page', () => {
    const chargeBreakdown = toClientBooking(row(memberCharge)).chargeBreakdown;
    expect(bookingChargeLines({ chargeBreakdown })).toEqual({
      total: 147.9,
      lines: [
        { label: 'Airline fare (incl. taxes)', amount: 120 },
        { label: 'Platform fee', amount: 31 },
        { label: 'Member discount', amount: -3.1 },
      ],
    });
  });

  it('shows the member discount for a booking just made, from the review page figures', () => {
    const charge = bookingChargeLines({ amount: 147.9, fareBreakdown: { baseFare: 100, totalTax: 20, serviceFee: 27.9, memberDiscount: 3.1, totalAmount: 147.9 } });
    expect(charge.lines).toEqual([
      { label: 'Airline fare (incl. taxes)', amount: 120 },
      { label: 'Platform fee', amount: 31 },
      { label: 'Member discount', amount: -3.1 },
    ]);
  });

  it('prints the full fee and the member discount on the e-ticket', async () => {
    const segment = { flightNumber: 'DL713', carrierCode: 'DL', operatingCarrier: '', aircraft: '320', cabin: 'ECONOMY', origin: 'JFK', destination: 'LAX', departureDate: '2026-11-03', departureTime: '08:00', departureTerminal: '4', arrivalDate: '2026-11-03', arrivalTime: '11:05', arrivalTerminal: '2' };
    const booking = {
      type: 'flight', bookingReference: 'FLT1', status: 'confirmed', payment_status: 'paid', paymentStatus: 'paid', pnr: 'ABC123',
      bookingDate: '2026-10-25T04:06:21Z', totalAmount: 147.9, currency: 'USD', cabinClass: 'ECONOMY',
      chargeBreakdown: toClientBooking(row(memberCharge)).chargeBreakdown,
      travelers: [{ id: '1', type: 'ADULT', firstName: 'Asha', lastName: 'Rao' }],
      tickets: [{ number: '006-7513754072', travelerId: '1', validatingCarrier: 'DL', issuedOn: '2026-10-24' }],
      itineraries: [{ direction: 'onward', duration: 'PT6H5M', origin: 'JFK', destination: 'LAX', departureDate: '2026-11-03', arrivalDate: '2026-11-03', stops: 0, segments: [segment] }],
    };
    const text = Buffer.from(await buildTicketPdf(booking, { compress: false })).toString('latin1');

    expect(text).toContain('Jetsetters platform fee');
    expect(text).toContain('USD 31.00');
    expect(text).toContain('Member discount');
    expect(text).toContain('- USD 3.10');
    expect(text).toContain('USD 147.90');
  });
});
