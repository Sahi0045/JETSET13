import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FlightCard from '../../frontend/src/Pages/Common/flights/FlightCard.jsx';
import FlightFareOptions from '../../frontend/src/Pages/Common/flights/FlightFareOptions.jsx';
import { popularDestinationsFor } from '../../frontend/src/Pages/Common/flights/popularDestinations.js';

/**
 * What a visitor on a phone sees first (mobile audit, 6 Dec 2026).
 */

const flight = {
  id: 'f1',
  airline: { code: 'B6', name: 'Test Air', logo: '' },
  departure: { time: '15:33', airport: 'SFO', date: 'Thu, 24 Dec' },
  arrival: { time: '23:59', airport: 'JFK', date: 'Thu, 24 Dec' },
  duration: 'PT5H26M',
  stops: 0,
  flightNumber: 'B6-16',
  price: { amount: 172.4, total: '172.40', base: '140.00', currency: 'USD' },
  baggage: { checked: null, cabin: null },
  originalOffer: { id: 'f1', price: { total: '172.40' }, travelerPricings: [{ travelerType: 'ADULT', price: { currency: 'USD', total: '172.40' } }] },
};

beforeEach(() => {
  localStorage.setItem('userCurrency', 'USD');
});

describe('a result card on a phone', () => {
  // The price sat below the first screen: a visitor saw the airline and the
  // whole itinerary, but no price, until they scrolled.
  it('shows the price per person in its top row, beside the airline', () => {
    render(<FlightCard flight={flight} onViewPrices={() => {}} />);

    const top = screen.getByTestId('card-price-top');
    expect(top.textContent).toMatch(/\$172\.40/);
    expect(top.textContent).toMatch(/per person/);
    expect(top.className).toMatch(/lg:hidden/);
    expect(top.parentElement.textContent).toContain('Test Air');
  });
});

describe('the choose-your-fare window', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true, data: [] }) }));
  });

  // The return leg read "PT31H45M".
  it("writes each leg's time in the air as hours and minutes", async () => {
    const roundTrip = {
      ...flight,
      returnLeg: {
        departure: { time: '07:20', airport: 'JFK' },
        arrival: { time: '09:35', airport: 'SFO' },
        duration: 'PT31H45M',
        stops: 1,
      },
    };
    render(<FlightFareOptions flight={roundTrip} onClose={() => {}} onSelect={() => {}} />);

    const trip = await screen.findByTestId('fare-options-trip');
    expect(trip.textContent).toContain('31h 45m');
    expect(trip.textContent).toContain('5h 26m');
    expect(trip.textContent).not.toMatch(/PT\d/);
  });
});

describe('the cheapest-fares block outside the countries it has a list for', () => {
  const INDIA_ONLY = ['BLR', 'GOI', 'JAI', 'CCU', 'HYD', 'MAA'];

  it('offers international destinations, not Indian cities, to a visitor from Canada', () => {
    const picks = popularDestinationsFor('CA', 'YYZ');
    expect(picks.length).toBeGreaterThanOrEqual(8);
    for (const code of INDIA_ONLY) expect(picks).not.toContain(code);
  });

  it('offers international destinations when the country is unknown', () => {
    const picks = popularDestinationsFor('', 'XXX');
    expect(picks.length).toBeGreaterThanOrEqual(8);
    for (const code of INDIA_ONLY) expect(picks).not.toContain(code);
  });

  it('keeps the Indian list for a visitor in India, without their own airport', () => {
    const picks = popularDestinationsFor('IN', 'BOM');
    expect(picks).toContain('BLR');
    expect(picks).not.toContain('BOM');
  });

  it('keeps the US list for a visitor in the United States', () => {
    expect(popularDestinationsFor('US', 'SFO')).toEqual(expect.arrayContaining(['JFK', 'LHR']));
  });
});
