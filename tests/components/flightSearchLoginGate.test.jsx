import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FlightSearchRoute from '../../frontend/src/Pages/Common/flights/FlightSearchRoute.jsx';
import { searchAccess, searchReturnUrl } from '../../frontend/src/Pages/Common/flights/searchAccess.js';

const auth = { user: null, loading: false, signIn: vi.fn(), signInWithOAuth: vi.fn() };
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
vi.mock('../../frontend/src/lib/supabase', () => ({ default: {} }));
vi.mock('../../frontend/src/utils/googleIdentity', () => ({
  renderGoogleButton: () => Promise.resolve(false),
  exchangeGoogleCredential: vi.fn(),
}));
vi.mock('../../frontend/src/hooks/useCityNames', () => ({ default: () => ({ JFK: 'New York', CUN: 'Cancun', DEL: 'Delhi', BOM: 'Mumbai' }) }));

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
  auth.signIn = vi.fn(() => Promise.resolve({ data: {}, error: null }));
  auth.signInWithOAuth = vi.fn(() => Promise.resolve({ error: null }));
  sessionStorage.clear();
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
  const gateHeading = () => screen.queryByRole('heading', { name: /Log in to see\s*live fares/ });

  it('shows the login gate with the searched route, not the results', () => {
    renderRoute();
    expect(gateHeading()).toBeTruthy();
    expect(screen.getByText('Delhi (DEL) to Mumbai (BOM)')).toBeTruthy();
    expect(screen.queryByText('flight results')).toBeNull();
  });

  it('logs in on the card itself, with the email and password typed', async () => {
    renderRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in & view fares' }));
    expect(auth.signIn).toHaveBeenCalledWith('a@b.com', 'secret123');
  });

  it('shows the error when the password is wrong', async () => {
    auth.signIn = vi.fn(() => Promise.resolve({ error: { message: 'Invalid login credentials' } }));
    renderRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in & view fares' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Invalid login credentials');
  });

  it('Create a free account returns to the same search', () => {
    renderRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Create a free account' }));
    expect(screen.getByText('login page')).toBeTruthy();
    expect(loginState.returnUrl).toMatch(/^\/flights\/search\?.*from=DEL.*to=BOM/);
  });

  it("Google sign-in by redirect comes back to the same search when Google's button cannot load", async () => {
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(auth.signInWithOAuth).toHaveBeenCalledWith('google', expect.any(Object));
    expect(sessionStorage.getItem('auth_redirect')).toMatch(/^\/flights\/search\?.*from=DEL.*to=BOM/);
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
    expect(screen.queryByRole('heading', { name: /Log in to see\s*live fares/ })).toBeNull();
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
