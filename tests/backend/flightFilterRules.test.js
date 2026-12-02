import { describe, expect, it } from 'vitest';
import { sanitizeFilterReply, SORT_ORDERS } from '../../backend/services/flightFilterRules.js';

/**
 * What the server keeps of Gemini's reading of a sentence: only values the
 * results page can apply, and only airlines and airports that are in the
 * results. Anything else is dropped, with a note when the customer asked for it.
 */

const context = {
  currency: 'INR',
  price: { min: 0, max: 90000 },
  airlines: ['Air India', 'IndiGo', 'Air India Express'],
  originAirports: ['DEL'],
  destAirports: ['BLR'],
  roundTrip: false,
  departDate: '2026-12-17',
  today: '2026-12-02',
};

const read = (raw, ctx = context) => sanitizeFilterReply(raw, ctx);

describe('sanitizeFilterReply', () => {
  it('matches an airline in the results without case', () => {
    expect(read({ airlines: ['air india'] }).filters.airlines).toEqual(['Air India']);
  });

  it('drops an airline that is not in the results and says so', () => {
    const reply = read({ airlines: ['Emirates', 'IndiGo'] });
    expect(reply.filters.airlines).toEqual(['IndiGo']);
    expect(reply.notes).toContain('No Emirates flights in these results.');
  });

  it('leaves the airline filter alone when none of the airlines are in the results', () => {
    const reply = read({ airlines: ['Emirates'] });
    expect(reply.filters.airlines).toBeUndefined();
    expect(reply.notes).toContain('No Emirates flights in these results.');
  });

  it('turns a departure time into minutes', () => {
    expect(read({ outboundFrom: '18:00' }).filters.outboundTimes).toEqual([1080, 1439]);
    expect(read({ outboundTo: '11:59' }).filters.outboundTimes).toEqual([0, 719]);
    expect(read({ outboundFrom: '6:30', outboundTo: '9:00' }).filters.outboundTimes).toEqual([390, 540]);
  });

  it('drops an overnight range with a note', () => {
    const reply = read({ outboundFrom: '23:00', outboundTo: '05:00' });
    expect(reply.filters.outboundTimes).toBeUndefined();
    expect(reply.notes).toContain("Overnight time ranges can't be set here; please use the time filter.");
  });

  it('ignores return times on a one-way trip, and keeps them on a round trip', () => {
    expect(read({ returnFrom: '18:00' }).filters.returnTimes).toBeUndefined();
    expect(read({ returnFrom: '18:00' }, { ...context, roundTrip: true }).filters.returnTimes).toEqual([1080, 1439]);
  });

  it('keeps only 0, 1 and 2 stops', () => {
    expect(read({ stops: [0, 3, 'x', 1, 1] }).filters.stops).toEqual([0, 1]);
  });

  it('reads every stop count as no stops filter', () => {
    expect(read({ stops: [0, 1, 2] }).filters.stops).toBeUndefined();
  });

  it('reads a lowest price of 0 as no lowest price', () => {
    expect(read({ priceMin: 0, priceMax: 200, priceCurrency: 'USD' }).filters.price).toEqual({ min: null, max: 200, currency: 'USD' });
    expect(read({ priceMin: 0 }).filters.price).toBeUndefined();
  });

  it('keeps the currency the customer named', () => {
    expect(read({ priceMax: 600, priceCurrency: 'usd' }).filters.price).toEqual({ min: null, max: 600, currency: 'USD' });
  });

  it('uses the currency on screen when none is named', () => {
    expect(read({ priceMax: 5000 }).filters.price).toEqual({ min: null, max: 5000, currency: 'INR' });
  });

  it('ignores a negative price', () => {
    expect(read({ priceMax: -5 }).filters.price).toBeUndefined();
  });

  it('turns hours into minutes for the journey and the layover', () => {
    const { filters } = read({ maxJourneyHours: 5, maxLayoverHours: 1.5 });
    expect(filters.maxJourney).toBe(300);
    expect(filters.maxLayover).toBe(90);
  });

  it('takes bags, refundable and airports from their fixed choices', () => {
    const reply = read({ baggage: 'included', refundable: 'maybe', originAirports: ['del', 'BOM'] });
    expect(reply.filters.baggage).toBe('included');
    expect(reply.filters.refundable).toBeUndefined();
    expect(reply.filters.originAirports).toEqual(['DEL']);
    expect(reply.notes).toContain('No flights from BOM in these results.');
  });

  it("sorts only by the page's own orders", () => {
    expect(SORT_ORDERS).toEqual(['price', '-price', 'recommended', 'nonstop_first', 'duration', 'departure', 'arrival']);
    expect(read({ sort: 'duration' }).sort).toBe('duration');
    expect(read({ sort: 'cheapest' }).sort).toBeNull();
  });

  it('turns a new date into a search-again offer', () => {
    expect(read({ newDate: '2026-12-18' }).newSearch).toEqual({ departDate: '2026-12-18' });
    expect(read({ newDate: '2026-12-17' }).newSearch).toBeNull();
    expect(read({ newDate: '2026-11-30' }).newSearch).toBeNull();
    expect(read({ newDate: '18 Dec' }).newSearch).toBeNull();
    expect(read({ newDate: '2026-02-30' }).newSearch).toBeNull();
  });

  it('turns a weekday into that day nearest the searched date', () => {
    expect(read({ newWeekday: 'friday' }).newSearch).toEqual({ departDate: '2026-12-18' });
    expect(read({ newWeekday: 'Monday' }).newSearch).toEqual({ departDate: '2026-12-14' });
    expect(read({ newWeekday: 'sunday' }).newSearch).toEqual({ departDate: '2026-12-20' });
    expect(read({ newWeekday: 'thursday' }).newSearch).toBeNull();
    expect(read({ newWeekday: 'someday' }).newSearch).toBeNull();
  });

  it('moves a weekday a week on when the nearest one has passed', () => {
    const soon = { ...context, departDate: '2026-12-03', today: '2026-12-02' };
    expect(read({ newWeekday: 'monday' }, soon).newSearch).toEqual({ departDate: '2026-12-07' });
  });

  it('prefers a date the customer named over a weekday', () => {
    expect(read({ newDate: '2026-12-24', newWeekday: 'friday' }).newSearch).toEqual({ departDate: '2026-12-24' });
  });

  it('turns another city into a note', () => {
    expect(read({ otherCity: 'Mumbai' }).notes).toContain('To search Mumbai, change the search above.');
  });

  it('reads null fields as not asked for', () => {
    const allNull = Object.fromEntries([
      'stops', 'airlines', 'outboundFrom', 'outboundTo', 'returnFrom', 'returnTo', 'priceMin', 'priceMax',
      'priceCurrency', 'maxJourneyHours', 'maxLayoverHours', 'baggage', 'refundable', 'originAirports',
      'destAirports', 'sort', 'newDate', 'otherCity',
    ].map((field) => [field, null]));
    expect(read(allNull)).toEqual({ filters: {}, sort: null, notes: [], newSearch: null });
    expect(read({ ...allNull, priceMax: 200, stops: [0] }).filters).toEqual({
      price: { min: null, max: 200, currency: 'INR' },
      stops: [0],
    });
  });

  it('reads an empty answer as nothing', () => {
    expect(read({})).toEqual({ filters: {}, sort: null, notes: [], newSearch: null });
    expect(read(null)).toEqual({ filters: {}, sort: null, notes: [], newSearch: null });
  });
});
