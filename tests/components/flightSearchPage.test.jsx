import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import currencyService from '../../frontend/src/Services/CurrencyService.js';
import { formatDateToISO, getSafeDate } from '../../frontend/src/utils/dateUtils.js';
import FlightSearchPage from '../../frontend/src/Pages/Common/flights/flightsearchpage.jsx';
import { withDepartureDate } from '../../frontend/src/Pages/Common/flights/searchResults.js';
import { clearOfHelpButtons } from '../../frontend/src/Pages/Common/helpButtonsLane.jsx';

/**
 * The flight results page, driven through its own fetches.
 *
 * Everything around the results is replaced by a stand-in - the site chrome,
 * the flight card, the filter sidebar and the modify form - so these exercise
 * what the page decides: which answer it shows, when it shows a failure, what
 * it searches for, and which page of results it is on.
 */

vi.mock('../../frontend/src/Pages/Common/Navbar', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/Footer', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/PageWrapper', () => ({ default: (Page) => Page }));
vi.mock('../../frontend/src/Pages/Common/flights/FlightCard', () => ({
  default: ({ flight }) => <div data-testid="flight-card">{flight.id}</div>,
}));
// The filter column beside the results. The phone drawer's copy renders the
// same component; only the column's buttons are needed here.
vi.mock('../../frontend/src/Pages/Common/flights/FlightFilterSidebar', () => ({
  default: ({ variant, onFilterChange, onResetAll }) => (variant === 'mobile' ? null : (
    <>
      <button type="button" onClick={() => onFilterChange('stops', [0])}>Only non-stop</button>
      <button type="button" onClick={() => onFilterChange('price', [0, 1])}>Cheap only</button>
      <button type="button" onClick={onResetAll}>Reset filters</button>
    </>
  )),
}));
vi.mock('../../frontend/src/Pages/Common/flights/FlightModifyBar', () => ({
  default: ({ onSearch }) => (
    <button type="button" onClick={() => onSearch(globalThis.__nextSearch)}>Modify search</button>
  ),
}));

const addDays = (isoDate, days) => {
  const date = getSafeDate(isoDate);
  date.setDate(date.getDate() + days);
  return formatDateToISO(date);
};
const D1 = addDays(formatDateToISO(new Date()), 30);
const D2 = addDays(D1, 1);
const D3 = addDays(D1, 2);

const response = (status, body) => ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const answer = (status, body) => Promise.resolve(response(status, body));

const card = (id, { stops = 0, price = 100 } = {}) => ({
  id,
  airline: 'Test Air',
  airlineCode: 'TA',
  flightNumber: `TA-${id}`,
  price: { amount: price, total: price.toFixed(2), currency: 'USD' },
  duration: '2h 0m',
  durationMinutes: 120,
  stops,
  departure: { time: '08:00', airport: 'DEL', date: D1 },
  arrival: { time: '10:00', airport: 'BOM', date: D1 },
});

let searchAnswer;
let aiAnswer;
let datePriceBodies;
let currentLocation;

const searchBodies = () => fetch.mock.calls
  .filter(([url]) => String(url).includes('/flights/search'))
  .map(([, init]) => JSON.parse(init.body));

const LocationProbe = () => {
  currentLocation = useLocation();
  return null;
};

const renderPage = (search = `from=DEL&to=BOM&date=${D1}`) => render(
  <MemoryRouter initialEntries={[`/flights/search?${search}`]}>
    <Routes>
      <Route path="/flights/search" element={<><FlightSearchPage /><LocationProbe /></>} />
    </Routes>
  </MemoryRouter>,
);

const stripButton = (isoDate) => screen
  .getByText(getSafeDate(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))
  .closest('button');

beforeEach(() => {
  localStorage.setItem('userCurrency', 'USD');
  window.scrollTo = vi.fn();
  datePriceBodies = [];
  searchAnswer = () => answer(200, { success: true, data: [] });
  aiAnswer = () => answer(200, { filters: {}, sort: null, notes: [], newSearch: null });
  globalThis.fetch = vi.fn((url, init = {}) => {
    const target = String(url);
    if (target.includes('/flights/search')) return searchAnswer(JSON.parse(init.body));
    if (target.includes('/chat/flight-filters')) return aiAnswer(JSON.parse(init.body));
    if (target.includes('/flights/date-prices')) {
      datePriceBodies.push(JSON.parse(init.body));
      return answer(200, { success: false, dateWisePrices: {} });
    }
    return answer(404, {});
  });
});

// The list opened on "Cheapest": on LHR-DEL the first result was a 29-hour
// trip with a 19-hour stop in Warsaw. It opens on the recommended order, which
// weighs price, time in the air and stops.
describe('the order the results open in', () => {
  it('is the recommended order, not the cheapest first', async () => {
    const slow = { ...card('slow', { stops: 2, price: 100 }), duration: '29h 20m', durationMinutes: 1760 };
    const quick = { ...card('quick', { stops: 0, price: 104 }), duration: '9h 55m', durationMinutes: 595 };
    const pricey = { ...card('pricey', { stops: 0, price: 300 }), duration: '10h 0m', durationMinutes: 600 };
    searchAnswer = () => answer(200, { success: true, data: [slow, quick, pricey] });
    renderPage();

    await screen.findByText('quick');
    expect(screen.getAllByTestId('flight-card').map((n) => n.textContent)).toEqual(['quick', 'slow', 'pricey']);
    expect(screen.getByText(/recommended for you/)).toBeTruthy();
  });
});

describe('a search that fails is shown as a failure', () => {
  // The page stored the error and never rendered it, so every failure read
  // "No flights found" beside a "Reset All Filters" button.
  it("shows a refused search's own reason", async () => {
    const reason = "Each infant travels on an adult's lap, so there must be at least as many adults as infants.";
    searchAnswer = () => answer(400, { success: false, error: reason });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(reason);
    expect(screen.queryByText('No flights found')).toBeNull();
  });

  it('says it could not load flights when the provider is down, and Retry searches again', async () => {
    let attempts = 0;
    searchAnswer = () => {
      attempts += 1;
      return attempts === 1
        ? answer(502, { success: false, error: 'Flight search failed' })
        : answer(200, { success: true, data: [card('a'), card('b')] });
    };
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/couldn't load flights/i);
    expect(alert.textContent).not.toContain('Flight search failed');

    fireEvent.click(within(alert).getByRole('button', { name: /retry/i }));

    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(2));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(searchBodies()).toHaveLength(2);
  });

  it('copes with a gateway timeout that answers in HTML', async () => {
    searchAnswer = () => Promise.resolve({ ok: false, status: 504, json: () => Promise.reject(new SyntaxError('Unexpected token <')) });
    renderPage();

    expect((await screen.findByRole('alert')).textContent).toMatch(/too long/i);
  });
});

describe('picking dates', () => {
  // A date click fired its own request with no abort and no staleness check,
  // so a slow answer for an earlier click could replace a later one.
  it('shows only the latest date searched, whatever order the answers arrive in', async () => {
    const pending = {};
    searchAnswer = (payload) => new Promise((resolve) => { pending[payload.departDate] = resolve; });
    renderPage();

    await waitFor(() => expect(pending[D1]).toBeDefined());
    await act(async () => pending[D1](response(200, { success: true, data: [card('first-date')] })));
    await screen.findByText('first-date');

    fireEvent.click(stripButton(D2));
    await waitFor(() => expect(pending[D2]).toBeDefined());
    fireEvent.click(stripButton(D3));
    await waitFor(() => expect(pending[D3]).toBeDefined());

    await act(async () => pending[D3](response(200, { success: true, data: [card('third-date')] })));
    await screen.findByText('third-date');

    // The earlier click's answer arrives last.
    await act(async () => pending[D2](response(200, { success: true, data: [card('second-date')] })));

    expect(screen.queryByText('second-date')).toBeNull();
    expect(screen.getByText('third-date')).toBeTruthy();
    expect(currentLocation.search).toContain(`date=${D3}`);
  });

  // The catch neither cleared nor reverted, so the old date's flights stayed
  // on screen under the newly selected date.
  it("never leaves the previous date's flights under a date whose search failed", async () => {
    searchAnswer = (payload) => (payload.departDate === D1
      ? answer(200, { success: true, data: [card('first-date')] })
      : answer(502, { success: false, error: 'Flight search failed' }));
    renderPage();
    await screen.findByText('first-date');

    fireEvent.click(stripButton(D2));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('first-date')).toBeNull();
    expect(stripButton(D2).className).toMatch(/\bselected\b/);
  });

  // The strip changed only the departure, so a day after the return searched a
  // trip that came home before it left.
  it('moves the return with the departure on a round trip', async () => {
    const back = addDays(D1, 1);
    searchAnswer = () => answer(200, { success: true, data: [card('round-trip')] });
    renderPage(`from=DEL&to=BOM&date=${D1}&returnDate=${back}`);
    await screen.findByText('round-trip');

    fireEvent.click(stripButton(D3));

    await waitFor(() => expect(searchBodies().at(-1)).toMatchObject({ departDate: D3, returnDate: addDays(back, 2) }));
    expect(currentLocation.search).toContain(`returnDate=${addDays(back, 2)}`);
  });

  it('keeps the trip length across months and daylight-saving changes', () => {
    expect(withDepartureDate({ departDate: '2026-10-30', returnDate: '2026-11-02' }, '2026-11-01'))
      .toMatchObject({ departDate: '2026-11-01', returnDate: '2026-11-04' });
    expect(withDepartureDate({ departDate: '2026-10-10', returnDate: '' }, '2026-10-12'))
      .toEqual({ departDate: '2026-10-12', returnDate: '' });
  });

  // A round trip's strip read "—" under every date. A tap on a date moves the
  // return with the departure, so each date is priced as a round trip of the
  // same length - never as a one-way fare, which is a different journey.
  it('prices a round trip strip as round trips of the same length', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('round-trip')] });
    renderPage(`from=DEL&to=BOM&date=${D1}&returnDate=${addDays(D1, 5)}`);
    await screen.findByText('round-trip');

    await waitFor(() => expect(datePriceBodies.length).toBeGreaterThan(0));
    expect(datePriceBodies.at(-1)).toMatchObject({ from: 'DEL', to: 'BOM', stayDays: 5 });
    expect(datePriceBodies.at(-1).dates).toContain(D1);
  });

  it('asks one-way prices, with no stay, for a one-way strip', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('one-way')] });
    renderPage(`from=DEL&to=BOM&date=${D1}`);
    await screen.findByText('one-way');

    await waitFor(() => expect(datePriceBodies.length).toBeGreaterThan(0));
    expect(datePriceBodies.at(-1)).not.toHaveProperty('stayDays');
  });

  it('moves the strip a week without searching, and marks no date in it as searched', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('first-date')] });
    renderPage();
    await screen.findByText('first-date');
    const searchesBefore = searchBodies().length;

    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));

    const week = [4, 5, 6, 7, 8, 9, 10].map((n) => addDays(D1, n));
    for (const isoDate of week) expect(stripButton(isoDate)).toBeTruthy();
    expect(document.querySelectorAll('.date-button.selected')).toHaveLength(0);
    expect(searchBodies()).toHaveLength(searchesBefore);
    expect(datePriceBodies.at(-1).dates).toEqual(week);
  });
});

describe('pages of results', () => {
  // On page 3, filtering down to 15 flights showed an empty page 3 that read
  // "No flights found".
  it('goes back to the first page when the filters change', async () => {
    const flights = Array.from({ length: 25 }, (_, i) => card(`f${i}`, { stops: i < 15 ? 0 : 1, price: 100 + i }));
    searchAnswer = () => answer(200, { success: true, data: flights });
    renderPage();

    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(10));
    // Let every update the arrival of results sets off finish first. Clicking
    // the moment the first cards appear raced the page's own settling on CI's
    // slower runner, which failed this test on main three times.
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(5));

    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Only non-stop' }));

    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(10));
    expect(screen.getAllByTestId('flight-card')[0].textContent).toBe('f0');
    expect(screen.queryByText('No flights found')).toBeNull();
  });

  // The box around the cards cut off whatever reached past its edges: the
  // first card's fare breakup opens upwards, so on a wide screen 122 px of its
  // 141 px were hidden. Measured on jetsetterss.com.
  it('lets a card show a pop-up past the edges of the results box', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('f0')] });
    renderPage();

    const box = (await screen.findByTestId('flight-card')).parentElement;
    expect(box.className).not.toMatch(/\boverflow-(hidden|clip)\b/);
  });

  // Select flight, Fare breakup and Flight Details sit at the right of each
  // card, where the help buttons float: from 1024 to 1536 px wide they lay on
  // them as the list scrolled by (jetsetterss.com, 27 Oct).
  it('keeps the cards clear of the help buttons in the corner', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('f0')] });
    renderPage();

    const row = (await screen.findByTestId('flight-card')).closest('.flex.gap-6');
    expect(row.className.split(/\s+/)).toContain(clearOfHelpButtons);
  });
});

/**
 * Clearing the filters brings every flight back.
 *
 * Both reset paths set the price to a fixed 0-50,000 in the display currency,
 * so a fare above it - any fare past USD 600 when prices are shown in rupees -
 * stayed hidden after "Reset all filters". And a currency switch left the
 * bounds in the old currency, hiding every fare whose converted price was
 * above the old maximum.
 */
describe('resetting the filters and switching currency', () => {
  afterEach(() => {
    currencyService.setCurrency('USD');
  });

  it('shows every flight again after either reset, whatever the fares cost', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('costly', { price: 60000 }), card('cheap', { price: 100 })] });
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(2));

    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Cheap only' }));
    await screen.findByText('No flights found');

    // The empty results' own button.
    fireEvent.click(screen.getByRole('button', { name: /Reset All Filters/i }));
    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(2));

    // The sidebar's.
    fireEvent.click(screen.getByRole('button', { name: 'Cheap only' }));
    await screen.findByText('No flights found');
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(2));
  });

  it('keeps every flight on screen when the currency changes', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('priced-in-dollars', { price: 1000 })] });
    renderPage();
    await screen.findByText('priced-in-dollars');

    // USD 1,000 is about INR 83,000: far above the dollar bounds it was filtered by.
    await act(async () => { currencyService.setCurrency('INR'); });
    // The old bounds showed only once the list was filtered again, so filter it
    // again - by a filter this flight passes.
    fireEvent.click(screen.getByRole('button', { name: 'Only non-stop' }));

    await waitFor(() => expect(screen.queryByText('No flights found')).toBeNull());
    expect(screen.getByText('priced-in-dollars')).toBeTruthy();
  });
});

describe('modify search', () => {
  it('searches the codes, puts the search on the URL and reprices the strip for the new passengers', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('result')] });
    renderPage();
    await screen.findByText('result');

    // A label with a code left behind by an earlier pick, and only the
    // passenger count changed - the strip's fares used to stay the old ones.
    globalThis.__nextSearch = {
      from: 'New Delhi (DEL)', fromCode: 'HYD', to: 'Mumbai (BOM)', toCode: 'BOM',
      departDate: D1, returnDate: '', tripType: 'oneWay', adults: 2, children: 0, infants: 0, travelClass: 'ECONOMY',
    };
    fireEvent.click(screen.getByRole('button', { name: 'Modify search' }));

    await waitFor(() => expect(searchBodies()).toHaveLength(2));
    expect(searchBodies()[1]).toMatchObject({ from: 'DEL', to: 'BOM', departDate: D1, adults: 2 });
    expect(currentLocation.search).toContain('from=DEL');
    expect(currentLocation.search).toContain('to=BOM');
    expect(currentLocation.search).toContain('adults=2');
    await waitFor(() => expect(datePriceBodies.at(-1)).toMatchObject({ from: 'DEL', to: 'BOM', adults: 2 }));

    // The same search again still searches again.
    fireEvent.click(screen.getByRole('button', { name: 'Modify search' }));
    await waitFor(() => expect(searchBodies()).toHaveLength(3));
  });
});

describe('prices for two travellers', () => {
  // The strip quoted the total for both travellers, which read as one ticket.
  it("puts one traveller's fare on the date strip, and says the prices are per person", async () => {
    const twoAdults = {
      ...card('two-adults', { price: 400 }),
      originalOffer: { price: { total: '400.00' }, travelerPricings: [
        { travelerType: 'ADULT', price: { total: '200.00' } },
        { travelerType: 'ADULT', price: { total: '200.00' } },
      ] },
    };
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/flights/search')) return answer(200, { success: true, data: [twoAdults] });
      if (target.includes('/flights/date-prices')) {
        return answer(200, { success: true, currency: 'USD', dateWisePrices: { [D2]: 400 }, lowestPrice: 400, pricesEach: { [D2]: 200 }, lowestPriceEach: 200 });
      }
      return answer(404, {});
    });
    renderPage(`from=DEL&to=BOM&date=${D1}&adults=2`);
    await screen.findByText('two-adults');

    await waitFor(() => expect(stripButton(D2).textContent).toMatch(/\$200/));
    expect(stripButton(D2).textContent).not.toMatch(/\$400/);
    expect(screen.getByText(/prices per person/)).toBeTruthy();
  });
});

describe('the cheapest day on the strip', () => {
  afterEach(() => localStorage.setItem('userCurrency', 'USD'));

  // Mon 2 Nov was marked "Cheapest" beside the searched Wed 4 Nov at the same
  // ₹9,530: the server picked one day by its exact dollar fare, and the
  // searched day was never marked.
  it('marks every day showing the lowest fare, the searched day too', async () => {
    localStorage.setItem('userCurrency', 'INR');
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/flights/search')) return answer(200, { success: true, data: [card('searched-day')] });
      if (target.includes('/flights/date-prices')) {
        return answer(200, { success: true, currency: 'USD', pricesEach: { [D1]: 109.83, [D2]: 109.82, [D3]: 130 }, lowestPriceEach: 109.82 });
      }
      return answer(404, {});
    });
    renderPage();
    await screen.findByText('searched-day');

    await waitFor(() => expect(stripButton(D3).textContent).toMatch(/₹/));
    expect(stripButton(D1).textContent).toContain('Cheapest');
    expect(stripButton(D2).textContent).toContain('Cheapest');
    expect(stripButton(D3).textContent).not.toContain('Cheapest');
  });
});

describe('the AI filter box', () => {
  const askAi = async (sentence) => {
    const box = await screen.findByRole('textbox', { name: /describe the flight you want/i });
    fireEvent.change(box, { target: { value: sentence } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  };

  it('narrows the results to what the sentence asks for, from what is on the page', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('direct', { stops: 0, price: 300 }), card('onestop', { stops: 1, price: 100 })] });
    let sent;
    aiAnswer = (body) => {
      sent = body;
      return answer(200, { filters: { stops: [0] }, sort: 'duration', notes: [], newSearch: null });
    };
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('flight-card')).toHaveLength(2));

    await askAi('nonstop please');

    await waitFor(() => expect(screen.getAllByTestId('flight-card').map((el) => el.textContent)).toEqual(['direct']));
    expect(sent.text).toBe('nonstop please');
    expect(sent.context).toMatchObject({ currency: 'USD', airlines: ['Test Air'], originAirports: ['DEL'], destAirports: ['BOM'], departDate: D1 });
    expect(screen.getByText('Direct')).toBeTruthy();
  });

  it('shows the applied chips on phones too', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('direct', { stops: 0 }), card('onestop', { stops: 1 })] });
    aiAnswer = () => answer(200, { filters: { stops: [0] }, sort: null, notes: [], newSearch: null });
    renderPage();
    await askAi('direct');

    let node = (await screen.findByText('Applied:')).parentElement;
    while (node) {
      expect(String(node.className || '')).not.toMatch(/(^|\s)hidden(\s|$)/);
      node = node.parentElement;
    }
  });

  it('searches the new date it offers', async () => {
    searchAnswer = () => answer(200, { success: true, data: [card('a')] });
    aiAnswer = () => answer(200, { filters: {}, sort: null, notes: [], newSearch: { departDate: D2 } });
    renderPage();
    await askAi('same flight a day later');

    fireEvent.click(await screen.findByRole('button', { name: /search again for/i }));

    await waitFor(() => expect(currentLocation.search).toContain(`date=${D2}`));
  });

  it('is not shown while there are no results', async () => {
    renderPage();
    await waitFor(() => expect(searchBodies()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText(/searching for the best flights/i)).toBeNull());
    expect(screen.queryByRole('textbox', { name: /describe the flight you want/i })).toBeNull();
  });
});
