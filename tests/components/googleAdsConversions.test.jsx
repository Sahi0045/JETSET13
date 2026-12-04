import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What the site reports to Google Ads: every lead form saved, and every paid
 * flight booking with what was paid. Neither was reported before.
 */
const { adsConversion } = vi.hoisted(() => ({ adsConversion: vi.fn() }));

vi.mock('../../frontend/src/lib/googleAds', () => ({ adsConversion, loadGoogleAds: vi.fn(), GOOGLE_ADS_ID: 'AW-17535417438' }));
vi.mock('../../frontend/src/Pages/Common/Navbar', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/Footer', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/PageWrapper', () => ({ default: (Page) => Page }));
vi.mock('../../frontend/src/contexts/SupabaseAuthContext', () => ({ useSupabaseAuth: () => ({ user: null }) }));

const { default: FlightCreateOrders } = await import('../../frontend/src/Pages/Common/flights/FlightCreateOrders.jsx');
const { crmLead } = await import('../../frontend/src/lib/crm.js');

const offer = {
  itineraries: [{ segments: [{ id: '1', departure: { iataCode: 'JFK', at: '2026-11-15T19:25:00' }, arrival: { iataCode: 'LHR', at: '2026-11-16T06:10:00' }, carrierCode: 'FI', number: '614' }] }],
  price: { total: '291.00', currency: 'USD' },
  travelerPricings: [{ travelerType: 'ADULT' }],
};
const orderData = {
  orderId: 'FLT1',
  transactionId: 'SI-1',
  amount: 291,
  originalOffer: offer,
  selectedFlight: { originalOffer: offer, itineraries: offer.itineraries },
  passengerData: [{ firstName: 'Jane', lastName: 'Doe', gender: 'FEMALE', dateOfBirth: '1990-01-01', email: 'jane@example.com', type: 'ADULT' }],
  bookingDetails: { contact: { email: 'jane@example.com' }, isInternational: true },
};

const reply = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: '',
  headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null), forEach: (fn) => fn('application/json', 'content-type') },
  text: async () => JSON.stringify(body),
});

const renderOrderPage = () => render(
  <MemoryRouter initialEntries={[{ pathname: '/flight-create-orders', state: orderData }]}>
    <Routes><Route path="/flight-create-orders" element={<FlightCreateOrders />} /></Routes>
  </MemoryRouter>
);

beforeEach(() => {
  adsConversion.mockReset();
  localStorage.clear();
});

describe('a paid flight booking', () => {
  it('is reported as a purchase with what was paid and its reference', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { success: true, pnr: 'ABC123', bookingReference: 'FLT1', ticketed: true })));
    const { container } = renderOrderPage();

    await waitFor(() => expect(container.textContent).toMatch(/FLT1|ABC123/));
    await waitFor(() => expect(adsConversion).toHaveBeenCalledWith('purchase', { value: 291, transactionId: 'FLT1' }));
    expect(adsConversion).toHaveBeenCalledTimes(1);
  });

  it('is not reported when the money went back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { success: true, pnr: 'ABC123', bookingReference: 'FLT1', ticketed: false, paymentState: 'returned' })));
    const { container } = renderOrderPage();

    await waitFor(() => expect(container.textContent).toMatch(/FLT1|ABC123/));
    expect(adsConversion).not.toHaveBeenCalled();
  });

  it('is not reported when the booking failed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(402, { success: false, code: 'PAYMENT_NOT_CAPTURED', error: 'Payment for this booking has not been captured.' })));
    const { container } = renderOrderPage();

    await waitFor(() => expect(container.textContent).toMatch(/Payment not completed/));
    expect(adsConversion).not.toHaveBeenCalled();
  });
});

describe('a lead form', () => {
  it('is reported as a lead once the request is saved', () => {
    crmLead('Quote Requested', { name: 'Asha', email: 'asha@example.com' }, { product: 'flight' });

    expect(adsConversion).toHaveBeenCalledWith('lead');
  });
});
