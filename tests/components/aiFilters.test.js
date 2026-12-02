import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_FAILURE_COPY,
  AI_RATE_LIMIT_COPY,
  aiFilterContext,
  isEmptyReply,
  mergeAiFilters,
  readAiFilters,
} from '../../frontend/src/Pages/Common/flights/aiFilters.js';
import { filtersWithin } from '../../frontend/src/Pages/Common/flights/searchResults.js';

/**
 * The results page's side of the AI filter box: what it tells the server
 * about the page, and how an answer lands on the filters already set.
 */

const bounds = { min: 0, max: 40000 };
const toDisplay = (amount, currency) => (currency === 'USD' ? amount * 84 : amount);
const reply = (filters, extra = {}) => ({ filters, sort: null, notes: [], newSearch: null, ...extra });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mergeAiFilters', () => {
  it('keeps what the answer does not mention', () => {
    const current = { ...filtersWithin(bounds), stops: [0] };
    const next = mergeAiFilters(current, reply({ airlines: ['IndiGo'] }), { bounds, toDisplay });
    expect(next.stops).toEqual([0]);
    expect(next.airlines).toEqual(['IndiGo']);
  });

  it('converts a dollar price into the currency on screen and keeps it inside the range', () => {
    const current = filtersWithin(bounds);
    expect(mergeAiFilters(current, reply({ price: { min: null, max: 600, currency: 'USD' } }), { bounds, toDisplay }).price)
      .toEqual([0, 40000]);
    expect(mergeAiFilters(current, reply({ price: { min: null, max: 300, currency: 'USD' } }), { bounds, toDisplay }).price)
      .toEqual([0, 25200]);
    expect(mergeAiFilters(current, reply({ price: { min: 5000, max: null, currency: 'INR' } }), { bounds, toDisplay }).price)
      .toEqual([5000, 40000]);
  });

  it('leaves the price alone when it makes no sense', () => {
    const current = { ...filtersWithin(bounds), price: [100, 30000] };
    expect(mergeAiFilters(current, reply({ price: { min: 500, max: 100, currency: 'INR' } }), { bounds, toDisplay }).price)
      .toEqual([100, 30000]);
    expect(mergeAiFilters(current, reply({ price: { min: null, max: 10, currency: 'XYZ' } }), { bounds, toDisplay: () => NaN }).price)
      .toEqual([100, 30000]);
  });
});

describe('aiFilterContext', () => {
  it('builds the context from the page and nothing else', () => {
    const context = aiFilterContext({
      priceRangeBounds: bounds,
      displayCurrency: 'INR',
      allAirlines: ['Air India', 'IndiGo'],
      airportStats: { origins: [{ code: 'DEL', city: 'Delhi', count: 3 }], dests: [{ code: 'BLR', city: 'Bengaluru', count: 3 }] },
      isRoundTrip: false,
      searchData: { from: 'DEL', to: 'BLR', departDate: '2026-12-17', travelers: 2 },
      today: '2026-12-02',
    });
    expect(context).toEqual({
      currency: 'INR',
      price: { min: 0, max: 40000 },
      airlines: ['Air India', 'IndiGo'],
      originAirports: ['DEL'],
      destAirports: ['BLR'],
      roundTrip: false,
      departDate: '2026-12-17',
      today: '2026-12-02',
    });
  });
});

describe('isEmptyReply', () => {
  it('is true only when nothing was understood', () => {
    expect(isEmptyReply(reply({}))).toBe(true);
    expect(isEmptyReply(null)).toBe(true);
    expect(isEmptyReply(reply({}, { sort: 'price' }))).toBe(false);
    expect(isEmptyReply(reply({}, { notes: ['No Emirates flights in these results.'] }))).toBe(false);
    expect(isEmptyReply(reply({}, { newSearch: { departDate: '2026-12-18' } }))).toBe(false);
    expect(isEmptyReply(reply({ stops: [0] }))).toBe(false);
  });
});

describe('readAiFilters', () => {
  const context = { currency: 'USD', airlines: ['IndiGo'] };

  it('posts the sentence and context and returns the answer', async () => {
    const answer = reply({ stops: [0] });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(answer) });
    vi.stubGlobal('fetch', fetchMock);

    await expect(readAiFilters('nonstop', context)).resolves.toEqual(answer);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/chat\/flight-filters$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ text: 'nonstop', context });
  });

  it('says to wait when there are too many requests', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve({}) }));
    await expect(readAiFilters('nonstop', context)).rejects.toThrow(AI_RATE_LIMIT_COPY);
  });

  it('gives the failure copy when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(readAiFilters('nonstop', context)).rejects.toThrow(AI_FAILURE_COPY);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({ error: 'x' }) }));
    await expect(readAiFilters('nonstop', context)).rejects.toThrow(AI_FAILURE_COPY);
  });
});
