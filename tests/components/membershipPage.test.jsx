import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The membership page sells a prepaid pass. A member whose pass ended could not
 * buy another: the page read the old tier as "Current Plan" and disabled both
 * buttons. It also promised perks the site cannot give.
 */
const { state, service } = vi.hoisted(() => ({
  state: { user: { id: 'u1', email: 'asha@example.com' }, status: null },
  service: { createCheckoutSession: vi.fn(), completeAfterPayment: vi.fn(), getStatus: vi.fn() },
}));

vi.mock('../../frontend/src/contexts/SupabaseAuthContext', () => ({ useSupabaseAuth: () => ({ user: state.user }) }));
vi.mock('../../frontend/src/hooks/queries', () => ({
  useSubscriptionStatus: () => ({ data: state.status ? { success: true, data: state.status } : undefined, refetch: vi.fn() }),
}));
vi.mock('../../frontend/src/Services/SubscriptionService', () => ({ default: service }));
vi.mock('../../frontend/src/Pages/Common/Navbar', () => ({ default: () => null }));
vi.mock('../../frontend/src/Pages/Common/Footer', () => ({ default: () => null }));

const { default: Membership } = await import('../../frontend/src/Pages/Common/Membership.jsx');
const renderPage = (url = '/membership') => render(<MemoryRouter initialEntries={[url]}><Membership /></MemoryRouter>);
const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();

beforeEach(() => {
  state.user = { id: 'u1', email: 'asha@example.com' };
  state.status = null;
  Object.values(service).forEach((fn) => fn.mockReset());
});

describe('the membership page', () => {
  it('lets a member whose pass ended buy another', () => {
    state.status = { subscription_tier: null, subscription_end_date: '2026-07-28T09:36:00.000Z', active: false };
    renderPage();

    expect(screen.getByText(/Your membership ended on July 28, 2026/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buy 1-month pass' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Buy 12-month pass' }).disabled).toBe(false);
  });

  it('lets an active member add time, and says until when it runs', () => {
    state.status = { subscription_tier: 'premium_annual', subscription_end_date: inDays(40), active: true };
    renderPage();

    expect(screen.getByText(/Your membership runs until/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add 12 months' }).disabled).toBe(false);
  });

  it('sends only the pass chosen, never a price', async () => {
    service.createCheckoutSession.mockResolvedValue({ success: false, message: 'nope' });
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Buy 12-month pass' }));

    await waitFor(() => expect(service.createCheckoutSession).toHaveBeenCalledWith({ planId: 'premium_annual' }));
  });

  it('promises only what membership gives', () => {
    renderPage();
    const text = document.body.textContent;

    expect(text).toContain('service fee');
    expect(text).toContain('no automatic renewal');
    for (const gone of ['seat selection', 'checked baggage', 'flash sale', 'newsletter', 'Cancel anytime', 'renews']) {
      expect(text.toLowerCase()).not.toContain(gone.toLowerCase());
    }
  });

  it('confirms a returning payment once', async () => {
    service.completeAfterPayment.mockResolvedValue({ success: true, alreadyActive: false });
    const { rerender } = renderPage('/membership?status=success&tx=SUB-1');
    rerender(<MemoryRouter initialEntries={['/membership?status=success&tx=SUB-1']}><Membership /></MemoryRouter>);

    expect(await screen.findByText('Welcome! Your membership is now active.')).toBeTruthy();
    expect(service.completeAfterPayment).toHaveBeenCalledTimes(1);
    expect(service.completeAfterPayment).toHaveBeenCalledWith('SUB-1');
  });
});
