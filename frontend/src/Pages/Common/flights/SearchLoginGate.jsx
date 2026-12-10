import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSupabaseAuth } from '../../../contexts/SupabaseAuthContext';
import supabase from '../../../lib/supabase';
import { renderGoogleButton, exchangeGoogleCredential } from '../../../utils/googleIdentity';
import { crmTrack } from '../../../lib/crm';
import useCityNames from '../../../hooks/useCityNames';
import { isMultiCity } from './searchQuery';
import { searchReturnUrl } from './searchAccess';
import './SearchLoginGate.css';

const codeOf = (value) => {
  const text = String(value || '').trim();
  const match = text.match(/\(([A-Z]{3})\)\s*$/);
  if (match) return match[1];
  if (/^[A-Za-z]{3}$/.test(text)) return text.toUpperCase();
  return text.split(',')[0].trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const cityOf = (value, cityNames) => {
  const text = String(value || '').trim();
  const named = text.replace(/\s*\([A-Z]{3}\)\s*$/, '');
  if (named && named !== text) return named;
  return cityNames[codeOf(text)] || '';
};

const dateLabel = (iso) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

const travellersLabel = (searchData) => {
  const adults = Number(searchData?.adults ?? searchData?.travelers ?? 1) || 1;
  const others = (Number(searchData?.children) || 0) + (Number(searchData?.infants) || 0);
  if (others === 0) return `${adults} adult${adults === 1 ? '' : 's'}`;
  const total = adults + others;
  return `${total} travellers`;
};

export function searchSummary(searchData) {
  if (!searchData) return '';
  if (isMultiCity(searchData)) {
    const legs = searchData.legs || [];
    return [legs[0]?.from, ...legs.map((leg) => leg.to)].map(codeOf).filter(Boolean).join(' → ');
  }
  const route = [codeOf(searchData.from), codeOf(searchData.to)].filter(Boolean).join(' → ');
  const dates = [dateLabel(searchData.departDate), dateLabel(searchData.returnDate)].filter(Boolean).join(' – ');
  return [route, dates].filter(Boolean).join(' · ');
}

const PlaneIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
  </svg>
);

const GoogleMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-1 2.3-2 3v2.5h3.3c1.9-1.8 3-4.4 3-7.3z" />
    <path fill="#34A853" d="M12 22c2.8 0 5.1-.9 6.8-2.5l-3.3-2.5c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.8v2.6C4.5 19.7 8 22 12 22z" />
    <path fill="#FBBC05" d="M6.2 13.7c-.2-.6-.3-1.1-.3-1.7s.1-1.2.3-1.7V7.7H2.8C2.3 9 2 10.5 2 12s.3 3 .8 4.3l3.4-2.6z" />
    <path fill="#EA4335" d="M12 6c1.5 0 2.9.5 3.9 1.5l2.9-2.9C17.1 3 14.8 2 12 2 8 2 4.5 4.3 2.8 7.7l3.4 2.6C7 7.8 9.3 6 12 6z" />
  </svg>
);

export default function SearchLoginGate({ searchData }) {
  const navigate = useNavigate();
  const { signIn, signInWithOAuth } = useSupabaseAuth();
  const returnUrl = searchReturnUrl(searchData);
  const summary = searchSummary(searchData);

  const multiCity = searchData ? isMultiCity(searchData) : false;
  const fromValue = multiCity ? searchData.legs?.[0]?.from : searchData?.from;
  const toValue = multiCity ? searchData.legs?.[searchData.legs.length - 1]?.to : searchData?.to;
  const cityNames = useCityNames([codeOf(fromValue), codeOf(toValue)]);
  const fromCity = cityOf(fromValue, cityNames);
  const toCity = cityOf(toValue, cityNames);
  const dates = [dateLabel(searchData?.departDate), dateLabel(searchData?.returnDate)].filter(Boolean).join(' – ');
  const travellers = travellersLabel(searchData);

  const [formOpen, setFormOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const googleRef = useRef(null);
  const [googleReady, setGoogleReady] = useState(false);

  useEffect(() => {
    crmTrack('Search Login Required', { search: summary || undefined });
  }, [summary]);

  useEffect(() => {
    if (formOpen) return undefined;
    let cancelled = false;
    const width = Math.min(360, Math.max(220, (googleRef.current?.parentElement?.clientWidth || 340)));
    renderGoogleButton(googleRef.current, async ({ credential, nonce }) => {
      setError('');
      const { error: exchangeError } = await exchangeGoogleCredential(supabase, { credential, nonce });
      if (exchangeError) setError(exchangeError.message || 'Google sign-in failed. Please try again.');
    }, { width, text: 'continue_with' }).then((ok) => { if (!cancelled) setGoogleReady(ok); });
    return () => { cancelled = true; };
  }, [formOpen]);

  // Google's script is blocked in some browsers (Brave): sign in by redirect instead.
  const googleRedirect = async () => {
    setError('');
    sessionStorage.setItem('auth_redirect', returnUrl);
    const { error: oauthError } = await signInWithOAuth('google', { queryParams: { access_type: 'offline', prompt: 'consent' } });
    if (oauthError) setError(oauthError.message || 'Google sign-in failed. Please try again.');
  };

  const submitLogin = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setBusy(true);
    setError('');
    const { error: loginError } = await signIn(email.trim(), password);
    if (loginError) {
      setError(loginError.message || 'Invalid email or password. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div className="sgate-shell">
      <div className="sgate-backdrop" aria-hidden="true">
        <img src="/images/flight-search-gate.webp" alt="" />
      </div>

      <header className="sgate-topbar">
        <Link to="/" className="sgate-brand" aria-label="Jetsetters home">
          <img src="/images/logos/jetsetters-logo-emblem-white.svg" alt="Jetsetters" className="sgate-logo" />
        </Link>
        {summary && (
          <div className="sgate-pill" aria-label="Your flight search">
            <PlaneIcon />
            <span>{summary}</span>
            <span className="sgate-dot sgate-hide-sm" aria-hidden="true" />
            <span className="sgate-hide-sm">{travellers}</span>
          </div>
        )}
      </header>

      <main className="sgate-stage">
        <section className="sgate-copy" aria-labelledby="sgate-headline">
          <div className="sgate-tag">
            <span className="sgate-tag-dot" aria-hidden="true" />
            <span>One step to your fares</span>
          </div>
          <h1 className="sgate-headline" id="sgate-headline">
            <span className="sgate-line"><span className="sgate-line-inner">Log in to see</span></span>
            <span className="sgate-line"><span className="sgate-line-inner">live fares</span></span>
          </h1>
          <p className="sgate-reassure">Your search is saved, and you come straight back to the results.</p>
        </section>

        <section className="sgate-card" aria-label="Log in to see flight fares">
          {searchData && (
            <div className="sgate-route">
              <div className="sgate-route-top">
                <div className="sgate-codes">
                  <span>{codeOf(fromValue)}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="13 6 19 12 13 18" />
                  </svg>
                  <span>{codeOf(toValue)}</span>
                </div>
                <span className="sgate-saved">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Saved
                </span>
              </div>
              {fromCity && toCity && (
                <div className="sgate-cities">{fromCity} ({codeOf(fromValue)}) to {toCity} ({codeOf(toValue)})</div>
              )}
              <div className="sgate-meta">
                {dates && (
                  <span className="sgate-meta-item">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    {dates}
                  </span>
                )}
                <span className="sgate-meta-item">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                  {travellers}
                </span>
              </div>
            </div>
          )}

          {!formOpen ? (
            <div className="sgate-actions">
              <div ref={googleRef} className="sgate-google-gis" style={{ display: googleReady ? 'flex' : 'none' }} />
              {!googleReady && (
                <button type="button" className="sgate-btn sgate-btn-google" onClick={googleRedirect}>
                  <GoogleMark />
                  Continue with Google
                </button>
              )}
              <div className="sgate-or" aria-hidden="true">or</div>
              <button type="button" className="sgate-btn sgate-btn-primary" onClick={() => { setError(''); setFormOpen(true); }}>
                Log in
              </button>
              <button type="button" className="sgate-btn sgate-btn-secondary" onClick={() => navigate('/signup', { state: { returnUrl } })}>
                Create a free account
              </button>
            </div>
          ) : (
            <form className="sgate-form" onSubmit={submitLogin} noValidate>
              <div className="sgate-form-head">
                <span className="sgate-form-title">Log in to Jetsetters</span>
                <button type="button" className="sgate-back" onClick={() => { setError(''); setFormOpen(false); }}>Back</button>
              </div>
              <div className="sgate-field">
                <label htmlFor="sgate-email">Email address</label>
                <input id="sgate-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
              </div>
              <div className="sgate-field">
                <label htmlFor="sgate-password">Password</label>
                <input id="sgate-password" type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <button type="submit" className="sgate-btn sgate-btn-primary" disabled={busy}>
                {busy ? 'Logging in…' : 'Log in & view fares'}
              </button>
              <Link to="/forgot-password" className="sgate-forgot">Forgot password?</Link>
            </form>
          )}

          {error && <div className="sgate-error" role="alert">{error}</div>}

          <p className="sgate-foot">Free Jetsetters account · Live airline fares</p>
        </section>
      </main>
    </div>
  );
}
