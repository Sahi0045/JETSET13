import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Plane } from 'lucide-react';
import Navbar from '../Navbar';
import Footer from '../Footer';
import { crmTrack } from '../../../lib/crm';
import { isMultiCity } from './searchQuery';
import { searchReturnUrl } from './searchAccess';

const placeLabel = (value) => String(value || '').trim();

const dateLabel = (iso) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

export function searchSummary(searchData) {
  if (!searchData) return '';
  if (isMultiCity(searchData)) {
    const legs = searchData.legs || [];
    return [legs[0]?.from, ...legs.map((leg) => leg.to)].map(placeLabel).filter(Boolean).join(' → ');
  }
  const route = [placeLabel(searchData.from), placeLabel(searchData.to)].filter(Boolean).join(' → ');
  const dates = [dateLabel(searchData.departDate), dateLabel(searchData.returnDate)].filter(Boolean).join(' – ');
  return [route, dates].filter(Boolean).join(' · ');
}

export default function SearchLoginGate({ searchData }) {
  const navigate = useNavigate();
  const returnUrl = searchReturnUrl(searchData);
  const summary = searchSummary(searchData);

  useEffect(() => {
    crmTrack('Search Login Required', { search: summary || undefined });
  }, [summary]);

  return (
    <div className="bg-[#F1FBFD] min-h-screen">
      <Navbar />
      <main className="container mx-auto max-w-xl px-5 py-12 sm:py-16">
        <div className="bg-white rounded-2xl shadow-md border border-[#D6ECF3] p-8 sm:p-10 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#F1FBFD] mb-5">
            <Lock className="h-8 w-8 text-[#055B75]" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-[#034457] mb-2">Log in to see live fares</h1>
          {summary && (
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#055B75] bg-[#F1FBFD] rounded-full px-4 py-1.5 mb-4">
              <Plane className="h-4 w-4" aria-hidden="true" />
              {summary}
            </p>
          )}
          <p className="text-gray-600 mb-7">
            A free Jetsetters account takes a minute. Your search is saved, and you come straight back to the results.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={() => navigate('/login', { state: { returnUrl } })}
              className="px-6 py-3 rounded-lg bg-[#055B75] hover:bg-[#034457] text-white font-semibold transition-colors"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup', { state: { returnUrl } })}
              className="px-6 py-3 rounded-lg border-2 border-[#055B75] text-[#055B75] hover:bg-[#F1FBFD] font-semibold transition-colors"
            >
              Create a free account
            </button>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
