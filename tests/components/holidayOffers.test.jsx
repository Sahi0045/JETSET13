import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HolidayOffers from '../../frontend/src/Pages/Common/flights/HolidayOffers.jsx';
import { offerStatus } from '../../frontend/src/Pages/Admin/HolidayOffers.jsx';

vi.mock('../../frontend/src/lib/supabase', () => ({ default: {} }));

const offers = [
  { id: '1', title: 'Christmas in New York', subtitle: 'Lights.', badge: 'Christmas', image_url: '/a.webp', destination_code: 'JFK', cta_label: 'Find flights', cta_url: '/flights' },
  { id: '2', title: 'Group trips', subtitle: '', badge: '', image_url: '/b.webp', destination_code: null, cta_label: 'Ask us', cta_url: '/request' },
  { id: '3', title: 'Partner deal', subtitle: '', badge: '', image_url: '/c.webp', destination_code: null, cta_label: 'See it', cta_url: 'https://partner.example/deal' },
];

const answer = (data) => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data }) });
const renderOffers = (onSelect = vi.fn()) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><HolidayOffers onSelectDestination={onSelect} /></MemoryRouter>
  </QueryClientProvider>,
);

beforeEach(() => { globalThis.fetch = vi.fn(() => answer(offers)); });

describe('holiday offers on the home page', () => {
  it('shows the live offers from the server', async () => {
    renderOffers();
    expect(await screen.findByRole('heading', { name: 'Christmas in New York' })).toBeTruthy();
    expect(screen.getByText('Christmas')).toBeTruthy();
    expect(fetch.mock.calls[0][0]).toMatch(/\/home-promotions$/);
  });

  it('an offer with an airport code searches flights to it', async () => {
    const onSelect = vi.fn();
    renderOffers(onSelect);
    fireEvent.click(await screen.findByRole('button', { name: /Find flights/ }));
    expect(onSelect).toHaveBeenCalledWith('JFK');
  });

  it('other offers link to our page or open a partner page in a new tab', async () => {
    renderOffers();
    expect((await screen.findByRole('link', { name: /Ask us/ })).getAttribute('href')).toBe('/request');
    const partner = screen.getByRole('link', { name: /See it/ });
    expect(partner.getAttribute('target')).toBe('_blank');
    expect(partner.getAttribute('rel')).toMatch(/noopener/);
  });

  it('shows nothing when no offer is live', async () => {
    globalThis.fetch = vi.fn(() => answer([]));
    const { container } = renderOffers();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.querySelector('#holiday-offers-heading')).toBeNull();
  });
});

describe('offer status in the admin list', () => {
  const today = '2026-12-10';
  it('labels live, scheduled, ended and off offers', () => {
    expect(offerStatus({ active: true, starts_on: '2026-12-01', ends_on: '2026-12-31' }, today).label).toBe('Live');
    expect(offerStatus({ active: true, starts_on: '2026-12-20', ends_on: null }, today).label).toBe('Scheduled');
    expect(offerStatus({ active: true, starts_on: null, ends_on: '2026-12-01' }, today).label).toBe('Ended');
    expect(offerStatus({ active: false, starts_on: null, ends_on: null }, today).label).toBe('Off');
  });
});
