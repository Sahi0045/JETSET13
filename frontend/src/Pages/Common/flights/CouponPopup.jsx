import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { endpoints } from '../../../config/api-src';
import { crmIdentify } from '../../../lib/crm';
import { useSupabaseAuth } from '../../../contexts/SupabaseAuthContext';
import { useLocationContext } from '../../../Context/LocationContext';
import { useLeadPopupEnabled } from '../../../hooks/queries/useLeadPopupEnabled';
import { CALLING_CODES, callingCodeDigits } from '../../../../../shared/countries';
import './CouponPopup.css';

export const POPUP_STORAGE_KEY = 'jt_coupon_popup';
export const POPUP_DELAY_MS = 8000;
const DISMISS_DAYS = 14;
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Poppins:wght@700&display=swap';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readMemory() {
  try {
    return JSON.parse(window.localStorage.getItem(POPUP_STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function remember(state) {
  try {
    window.localStorage.setItem(POPUP_STORAGE_KEY, JSON.stringify({ state, at: Date.now() }));
  } catch {
    // Private mode: the pop-up may show again next visit.
  }
}

/** Whether this browser should see the pop-up: never after an entry, and not for 14 days after "No thanks". */
export function shouldOfferPopup(memory, now = Date.now()) {
  if (!memory) return true;
  if (memory.state === 'entered') return false;
  return now - Number(memory.at || 0) > DISMISS_DAYS * 24 * 60 * 60 * 1000;
}

function loadFonts() {
  if (document.getElementById('cpop-fonts')) return;
  const link = document.createElement('link');
  link.id = 'cpop-fonts';
  link.rel = 'stylesheet';
  link.href = FONTS_URL;
  document.head.appendChild(link);
}

export default function CouponPopup() {
  const { user, loading: authLoading } = useSupabaseAuth();
  const { callingCode: locatedCode } = useLocationContext();
  const isSignedOut = !authLoading && !user;
  const { data: isEnabled = false } = useLeadPopupEnabled({ enabled: isSignedOut });
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState('form');
  const [form, setForm] = useState({ name: '', email: '', callingCode: '', phone: '', website: '' });
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const modalRef = useRef(null);
  const photoRef = useRef(null);

  useEffect(() => {
    if (!isSignedOut || !isEnabled || !shouldOfferPopup(readMemory())) return undefined;
    const timer = setTimeout(() => {
      loadFonts();
      setIsOpen(true);
    }, POPUP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isSignedOut, isEnabled]);

  useEffect(() => {
    if (!isOpen) return undefined;
    modalRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === 'Escape') close('dismissed');
    };
    const onScroll = () => {
      if (!photoRef.current || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const offset = Math.max(-28, Math.min(28, window.scrollY * 0.15));
      photoRef.current.style.transform = `translateY(${offset.toFixed(1)}px)`;
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const located = callingCodeDigits(locatedCode);
  const callingCode = form.callingCode || (located && CALLING_CODES.includes(`+${located}`) ? `+${located}` : '+1');
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  function close(memory) {
    if (memory) remember(memory);
    setIsOpen(false);
  }

  function goToSearch() {
    close();
    const search = document.getElementById('flight-search');
    search?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => search?.querySelector('input[name="from"]')?.focus(), 400);
  }

  async function submit(event) {
    event.preventDefault();
    if (isSending) return;
    const name = form.name.trim();
    const email = form.email.trim();
    const digits = form.phone.replace(/\D/g, '');
    if (name.length < 2) return setError('Please enter your name.');
    if (!EMAIL.test(email)) return setError('Please enter a valid email address.');
    if (digits.length < 7) return setError('Please enter a valid mobile number.');
    setError(null);
    setIsSending(true);
    try {
      const response = await fetch(endpoints.popupLeads, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, callingCode, phone: digits, sourcePage: window.location.pathname, website: form.website }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.success) {
        setError(body.error || 'Something went wrong. Please try again.');
        return;
      }
      crmIdentify(null, { email: email.toLowerCase(), name, phone: `${callingCode} ${digits}` });
      remember('entered');
      setStep('thanks');
    } catch {
      setError('We could not reach our server. Please check your connection and try again.');
    } finally {
      setIsSending(false);
    }
  }

  return createPortal(
    <div className="cpop-root">
      <div className="cpop-veil" aria-hidden="true" onClick={() => close('dismissed')} />
      <div className="cpop-stage">
        <div className="cpop-modal" role="dialog" aria-modal="true" aria-labelledby="cpop-headline" tabIndex={-1} ref={modalRef}>
          <img className="cpop-logo" src="/images/logos/jetsetters-logo-emblem-white.svg" alt="Jetsetters" />

          <button type="button" className="cpop-close" aria-label="Close offer pop-up" onClick={() => close('dismissed')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>

          <h2 className="cpop-headline" id="cpop-headline">Win up to $50<br />towards your flight</h2>

          <div className="cpop-photo-frame">
            <img
              ref={photoRef}
              className="cpop-photo-img"
              src="/images/popup/coupon-airport.webp"
              alt="An airliner on the tarmac beside a terminal boarding bridge"
            />
            <div className="cpop-photo-scrim" aria-hidden="true" />

            <div className="cpop-content">
              {step === 'form' ? (
                <>
                  <div className="cpop-prize-card">
                    <div className="cpop-tag">
                      <span className="cpop-tag-small">UP TO</span>
                      <span>$50 OFF</span>
                    </div>
                    <div className="cpop-prize-copy">Flight coupon<br />towards your next<br />flight</div>
                  </div>

                  <form className="cpop-form" onSubmit={submit} noValidate>
                    <input className="cpop-input" type="text" name="name" placeholder="Full name" aria-label="Full name" autoComplete="name" value={form.name} onChange={set('name')} maxLength={80} required />
                    <input className="cpop-input" type="email" name="email" placeholder="Email" aria-label="Email address" autoComplete="email" value={form.email} onChange={set('email')} maxLength={254} required />
                    <div className="cpop-phone">
                      <select className="cpop-country" aria-label="Country code" value={callingCode} onChange={set('callingCode')}>
                        {CALLING_CODES.map((code) => <option key={code} value={code}>{code}</option>)}
                      </select>
                      <span className="cpop-divider" aria-hidden="true" />
                      <input className="cpop-phone-input" type="tel" name="phone" placeholder="Mobile number" aria-label="Mobile number" autoComplete="tel-national" value={form.phone} onChange={set('phone')} maxLength={20} required />
                    </div>
                    <label className="cpop-honeypot" aria-hidden="true">
                      Website
                      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
                    </label>

                    {error && <div className="cpop-error" role="alert">{error}</div>}

                    <button type="submit" className="cpop-enter" disabled={isSending}>
                      <span className="cpop-enter-spacer" aria-hidden="true" />
                      <span>{isSending ? 'Sending…' : 'Enter now'}</span>
                      <svg className="cpop-enter-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="13 6 19 12 13 18" />
                      </svg>
                    </button>
                  </form>

                  <button type="button" className="cpop-no-thanks" onClick={() => close('dismissed')}>
                    <span aria-hidden="true">&times;</span>
                    <span>No thanks</span>
                  </button>

                  <p className="cpop-small-print">
                    Coupons are sent to selected entries. By continuing you agree to get offers from Jetsetters by email and SMS. Unsubscribe any time.
                  </p>
                </>
              ) : (
                <div className="cpop-thanks" aria-live="polite">
                  <div className="cpop-thanks-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <h3 className="cpop-thanks-title">You're in!</h3>
                  <p className="cpop-thanks-copy">
                    Thanks for entering. You have a chance to get a coupon worth up to $50. Keep an eye on your email and SMS.
                  </p>
                  <button type="button" className="cpop-thank-search" onClick={goToSearch}>Search flights</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
