import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FlightSearchRoute from '../../frontend/src/Pages/Common/flights/FlightSearchRoute.jsx';
import { searchAccess, searchReturnUrl } from '../../frontend/src/Pages/Common/flights/searchAccess.js';

const auth = { user: null, loading: false };
const guestSearch = { isPending: false, data: false };
const searchCalls = vi.fn();

vi.mock('../../frontend/src/contexts/SupabaseAuthContext', () => ({ useSupabaseAuth: () => auth }));
vi.mock('../../frontend/src/hooks/queries/useGuestFlightSearch', () => ({
  useGuestFlightSearch: (options) => { searchCalls(options); return guestSearch; },
}));
vi.mock('../../frontend/src/Pages/Common/flights/flightsearchpage', () => ({ default: () => <div>flight results</div> }));
vi.mock('../../frontend/src/Pages/Common/Navbar', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/Footer', () => ({ default: () => null }));
vi.mock('../../frontend/src/lib/crm', () => ({ crmTrack: vi.fn() }));

let loginState;
const LoginProbe = () => {
  loginState = useLocation().state;
  return <div>login page</div>;
};

const SEARCH_URL = '/flights/search?from=DEL&to=BOM&date=2026-12-18&adults=1';

const renderRoute = (entry = SEARCH_URL) => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes>
      <Route path="/flights/search" element={<FlightSearchRoute />} />
      <Route path="/login" element={<LoginProbe />} />
      <Route path="/signup" element={<LoginProbe />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  auth.user = null;
  auth.loading = false;
  guestSearch.isPending = false;
  guestSearch.data = false;
  loginState = undefined;
  searchCalls.mockClear();
});

describe('searchAccess', () => {
  it('lets a signed-in visitor search', () => {
    expect(searchAccess({ authLoading: false, user: { id: 'u1' }, guestSearch: { pending: false, enabled: false } })).toBe('allowed');
  });

  it('asks a signed-out visitor to log in while guest search is off', () => {
    expect(searchAccess({ authLoading: false, user: null, guestSearch: { pending: false, enabled: false } })).toBe('login');
  });

  it('lets a signed-out visitor search when an admin turned guest search on', () => {
    expect(searchAccess({ authLoading: false, user: null, guestSearch: { pending: false, enabled: true } })).toBe('allowed');
  });

  it('waits while the session or the switch is still loading', () => {
    expect(searchAccess({ authLoading: true, user: null, guestSearch: { pending: false, enabled: false } })).toBe('pending');
    expect(searchAccess({ authLoading: false, user: null, guestSearch: { pending: true, enabled: false } })).toBe('pending');
  });

  it('sends login back to the same search on the URL', () => {
    expect(searchReturnUrl({ from: 'DEL', to: 'BOM', departDate: '2026-12-18', travelers: 1, tripType: 'oneWay' }))
      .toMatch(/^\/flights\/search\?.*from=DEL.*to=BOM/);
    expect(searchReturnUrl(null)).toBe('/flights/search');
  });
});

describe('/flights/search for a signed-out visitor', () => {
  it('shows the login gate, not the results', () => {
    renderRoute();
    expect(screen.getByText('Log in to see live fares')).toBeTruthy();
    expect(screen.queryByText('flight results')).toBeNull();
  });

  it('Log in returns the visitor to the same search', () => {
    renderRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByText('login page')).toBeTruthy();
    expect(loginState.returnUrl).toMatch(/^\/flights\/search\?.*from=DEL.*to=BOM/);
  });

  it('Create a free account also returns to the search', () => {
    renderRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Create a free account' }));
    expect(loginState.returnUrl).toMatch(/^\/flights\/search\?/);
  });

  it('shows results when guest search is on', () => {
    guestSearch.data = true;
    renderRoute();
    expect(screen.getByText('flight results')).toBeTruthy();
  });
});

describe('/flights/search for a signed-in visitor', () => {
  it('shows the results and never asks the switch', () => {
    auth.user = { id: 'u1', email: 'a@b.c' };
    renderRoute();
    expect(screen.getByText('flight results')).toBeTruthy();
    expect(searchCalls).toHaveBeenLastCalledWith({ enabled: false });
  });

  it('shows neither results nor the gate while the session loads', () => {
    auth.loading = true;
    renderRoute();
    expect(screen.queryByText('flight results')).toBeNull();
    expect(screen.queryByText('Log in to see live fares')).toBeNull();
  });
});

describe('every results route goes through the gate', () => {
  it('/flights/search and /flight load FlightSearchRoute, not the bare results page', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/app.jsx'), 'utf8');
    const live = app.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
    expect(live).not.toMatch(/import\('\.\/Pages\/Common\/flights\/flightsearchpage'\)/);
    expect(live.match(/import\('\.\/Pages\/Common\/flights\/FlightSearchRoute'\)/g)).toHaveLength(2);
  });
});
