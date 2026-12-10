import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CouponPopup, { POPUP_DELAY_MS, POPUP_STORAGE_KEY, shouldOfferPopup } from '../../frontend/src/Pages/Common/flights/CouponPopup.jsx';

const auth = { user: null, loading: false };
const flag = { data: true };
const crmIdentify = vi.fn();

vi.mock('../../frontend/src/contexts/SupabaseAuthContext', () => ({ useSupabaseAuth: () => auth }));
vi.mock('../../frontend/src/Context/LocationContext', () => ({ useLocationContext: () => ({ callingCode: '+91' }) }));
vi.mock('../../frontend/src/hooks/queries/useLeadPopupEnabled', () => ({ useLeadPopupEnabled: () => flag }));
vi.mock('../../frontend/src/lib/crm', () => ({ crmIdentify: (...args) => crmIdentify(...args) }));

const open = async () => {
  render(<CouponPopup />);
  await act(async () => { vi.advanceTimersByTime(POPUP_DELAY_MS); });
};
const fill = (name, email, phone) => {
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: phone } });
};

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  auth.user = null;
  auth.loading = false;
  flag.data = true;
  crmIdentify.mockReset();
  globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }));
});
afterEach(() => vi.useRealTimers());

describe('when the coupon pop-up shows', () => {
  it('opens for a signed-out visitor after the delay, not before', async () => {
    render(<CouponPopup />);
    await act(async () => { vi.advanceTimersByTime(POPUP_DELAY_MS - 100); });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('heading', { name: /Win up to \$50/ })).toBeTruthy();
  });

  it('never opens for a signed-in customer', async () => {
    auth.user = { id: 'u1' };
    await open();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays closed when switched off in the admin panel', async () => {
    flag.data = false;
    await open();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('remembers an entry for good and "No thanks" for 14 days', () => {
    const now = Date.UTC(2026, 11, 11);
    expect(shouldOfferPopup(null, now)).toBe(true);
    expect(shouldOfferPopup({ state: 'entered', at: now - 1e11 }, now)).toBe(false);
    expect(shouldOfferPopup({ state: 'dismissed', at: now - 13 * 86400000 }, now)).toBe(false);
    expect(shouldOfferPopup({ state: 'dismissed', at: now - 15 * 86400000 }, now)).toBe(true);
  });

  it('stops the page behind from scrolling while open, and gives scrolling back on close', async () => {
    await open();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: /Close offer pop-up/ }));
    expect(document.body.style.overflow).toBe('');
  });

  it('"No thanks" closes it and is remembered', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /No thanks/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(POPUP_STORAGE_KEY)).state).toBe('dismissed');
  });
});

describe('entering', () => {
  it('saves the name, email and mobile, tells the CRM who it is and thanks the visitor', async () => {
    await open();
    expect(screen.getByLabelText('Country code').value).toBe('+91');
    fill('Jane Doe', 'Jane@Gmail.com', '88240 13820');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Enter now/ })); });

    const [url, request] = fetch.mock.calls[0];
    expect(url).toMatch(/\/popup-leads$/);
    expect(JSON.parse(request.body)).toMatchObject({ name: 'Jane Doe', email: 'Jane@Gmail.com', callingCode: '+91', phone: '8824013820', website: '' });
    expect(crmIdentify).toHaveBeenCalledWith(null, { email: 'jane@gmail.com', name: 'Jane Doe', phone: '+91 8824013820' });
    expect(screen.getByRole('heading', { name: "You're in!" })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(POPUP_STORAGE_KEY)).state).toBe('entered');
  });

  it('asks for a name, a valid email and a valid number before sending anything', async () => {
    await open();
    fill('', 'jane@gmail.com', '8824013820');
    fireEvent.click(screen.getByRole('button', { name: /Enter now/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/name/);
    fill('Jane', 'jane@', '8824013820');
    fireEvent.click(screen.getByRole('button', { name: /Enter now/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/email/);
    fill('Jane', 'jane@gmail.com', '123');
    fireEvent.click(screen.getByRole('button', { name: /Enter now/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/mobile/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows the server's reason and keeps the form when saving fails", async () => {
    fetch.mockImplementation(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ success: false, error: 'Too many tries. Please wait a few minutes and try again.' }) }));
    await open();
    fill('Jane Doe', 'jane@gmail.com', '8824013820');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Enter now/ })); });
    expect(screen.getByRole('alert').textContent).toMatch(/Too many tries/);
    expect(crmIdentify).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(POPUP_STORAGE_KEY)).toBeNull();
  });
});

describe('the pop-up styles', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/Pages/Common/flights/CouponPopup.css'), 'utf8');
  it("only style their own cpop- classes, since every page's CSS loads on every page", () => {
    const selectors = css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g, '').match(/(^|\})\s*([^{}@]+)\{/g) || [];
    for (const raw of selectors) {
      const selector = raw.replace(/^\}?\s*/, '').replace(/\{$/, '').trim();
      for (const part of selector.split(',')) expect(part.trim()).toMatch(/^\.cpop-/);
    }
  });
});
