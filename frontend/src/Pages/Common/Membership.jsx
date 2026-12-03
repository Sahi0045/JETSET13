import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarCheck, Check, Crown, Headphones, Mail, ShieldCheck, Tag } from 'lucide-react';
import Navbar from './Navbar';
import Footer from './Footer';
import SubscriptionService from '../../Services/SubscriptionService';
import { useSubscriptionStatus } from '../../hooks/queries';
import { useSupabaseAuth } from '../../contexts/SupabaseAuthContext';
import { MEMBERSHIP_TIERS, isMembershipActive } from '../../config/membership';

const MONTHLY = MEMBERSHIP_TIERS.premium_monthly;
const ANNUAL = MEMBERSHIP_TIERS.premium_annual;

const usd = (amount) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
const longDate = (iso) => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

const highlights = [
  { icon: Tag, title: 'Save on every flight', desc: '5-10% off our service fee' },
  { icon: Headphones, title: 'Priority support', desc: 'Your bookings handled first' },
  { icon: Mail, title: 'Member-only deals', desc: 'Offers by email, just for members' },
  { icon: CalendarCheck, title: 'No auto-charge', desc: 'We remind you before it ends' },
];

const Membership = () => {
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useSupabaseAuth();
  const { data: subData, refetch: refetchStatus } = useSubscriptionStatus(user?.id);
  const status = subData?.data || null;
  const active = isMembershipActive(status?.subscription_tier, status?.subscription_end_date);
  const endedOn = !active && status?.subscription_end_date && new Date(status.subscription_end_date) < new Date()
    ? status.subscription_end_date
    : null;
  const confirmedTx = useRef(null);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const result = query.get('status');
    const tx = query.get('tx');

    if (result === 'cancel') {
      setStatusMessage({ type: 'error', text: 'Checkout was cancelled. You have not been charged.' });
      return;
    }
    if (result !== 'success') return;
    if (!tx) {
      setStatusMessage({ type: 'success', text: 'Thank you! If you just paid, your membership will appear once the payment is confirmed.' });
      return;
    }
    // Confirm each payment once: the membership starts on the first answer.
    if (confirmedTx.current === tx) return;
    confirmedTx.current = tx;

    SubscriptionService.completeAfterPayment(tx).then((complete) => {
      if (complete.success) {
        setStatusMessage({
          type: 'success',
          text: complete.alreadyActive ? 'Your membership is already active.' : 'Welcome! Your membership is now active.',
        });
        refetchStatus();
      } else {
        setStatusMessage({
          type: 'error',
          text: complete.message || 'We could not confirm your payment yet. If you were charged, contact support with your receipt.',
        });
      }
    });
  }, [location.search]);

  const handleBuy = async (planId) => {
    if (!user) {
      navigate('/login', { state: { returnUrl: '/membership' } });
      return;
    }

    setLoading(true);
    setStatusMessage(null);
    const response = await SubscriptionService.createCheckoutSession({ planId });
    if (response.success && response.checkoutUrl) {
      window.location.href = response.checkoutUrl;
      return;
    }
    if (response.httpStatus === 401) {
      navigate('/login', { state: { returnUrl: '/membership' } });
      return;
    }
    setStatusMessage({ type: 'error', text: response.message || 'Failed to open the payment page. Please try again.' });
    setLoading(false);
  };

  const buyLabel = (plan) => {
    if (loading) return 'Opening payment…';
    if (active) return `Add ${plan.months === 1 ? '1 month' : '12 months'}`;
    return `Buy ${plan.label}`;
  };

  return (
    <div className="min-h-screen bg-[#F1FBFD] font-sans flex flex-col">
      <Navbar />

      <main className="flex-grow">
        <section className="relative overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.06] pointer-events-none"
            style={{ background: 'radial-gradient(1000px 400px at 50% -10%, #0890BC, transparent 60%)' }}
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10 text-center">
            <span className="inline-flex items-center gap-2 bg-[#055B75]/10 text-[#055B75] text-xs font-bold uppercase tracking-widest px-4 py-1.5 rounded-full mb-5">
              <Crown size={14} /> Jetsetters Membership
            </span>
            <h1 className="text-4xl md:text-5xl font-extrabold text-[#034457] mb-4 tracking-tight">
              Elevate every journey
            </h1>
            <p className="text-lg md:text-xl text-gray-600 max-w-2xl mx-auto">
              Save on every flight you book with us, get priority support and member-only deals.
            </p>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl mx-auto mt-10">
              {highlights.map((h) => (
                <div key={h.title} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 text-left">
                  <div className="w-11 h-11 rounded-xl bg-[#0890BC]/10 text-[#0890BC] flex items-center justify-center mb-3">
                    <h.icon size={20} />
                  </div>
                  <div className="font-bold text-gray-900 text-sm">{h.title}</div>
                  <div className="text-gray-500 text-xs mt-0.5">{h.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          {statusMessage && (
            <div className={`mb-8 p-4 rounded-xl text-center font-medium max-w-3xl mx-auto border ${statusMessage.type === 'success' ? 'bg-green-50 text-green-800 border-green-200' : 'bg-red-50 text-red-800 border-red-200'}`}>
              {statusMessage.text}
            </div>
          )}

          {active && (
            <div className="mb-12 p-6 bg-gradient-to-r from-[#F0FAFC] to-[#E3F1F6] border border-[#B9D0DC] rounded-2xl max-w-3xl mx-auto text-center shadow-sm" data-membership-active="">
              <span className="inline-flex p-3 bg-[#055B75] text-white rounded-full mb-4">
                <Crown className="w-7 h-7" />
              </span>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">You're a Jetsetters member</h2>
              <p className="text-gray-600 mb-1">
                Your membership runs until {status?.subscription_end_date ? longDate(status.subscription_end_date) : '—'}.
              </p>
              <p className="text-sm font-medium text-[#055B75]">Buying another pass adds its time to the end of this one.</p>
            </div>
          )}

          {endedOn && (
            <div className="mb-12 p-5 bg-white border border-[#B9D0DC] rounded-2xl max-w-3xl mx-auto text-center" data-membership-ended="">
              <p className="text-gray-700 font-medium">Your membership ended on {longDate(endedOn)}. Buy a pass below to start again.</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto items-stretch">
            <div className="bg-white rounded-3xl p-8 border border-gray-200 shadow-sm hover:shadow-lg transition-shadow duration-300 flex flex-col">
              <div className="mb-6">
                <h3 className="text-2xl font-bold text-gray-900 mb-1">1-month pass</h3>
                <p className="text-gray-500 text-sm">Try membership for a month.</p>
              </div>
              <div className="mb-6 flex items-end gap-1">
                <span className="text-5xl font-extrabold text-[#034457]">{usd(MONTHLY.price)}</span>
                <span className="text-gray-500 font-medium mb-2">for 1 month</span>
              </div>
              <ul className="space-y-3.5 mb-8 flex-grow">
                {MONTHLY.perks.map((perk) => (
                  <li key={perk} className="flex items-start text-gray-700">
                    <span className="w-5 h-5 rounded-full bg-green-100 text-green-600 flex items-center justify-center mr-3 shrink-0 mt-0.5">
                      <Check size={13} />
                    </span>
                    {perk}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => handleBuy(MONTHLY.id)}
                disabled={loading}
                className="w-full py-4 px-6 rounded-xl font-bold text-white bg-[#034457] hover:bg-[#055B75] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {buyLabel(MONTHLY)}
              </button>
            </div>

            <div className="relative rounded-3xl p-8 shadow-2xl flex flex-col text-white md:-translate-y-3"
              style={{ background: 'linear-gradient(155deg, #034457 0%, #055B75 55%, #0890BC 120%)' }}>
              <div className="absolute top-0 right-8 -translate-y-1/2">
                <span className="bg-[#65B3CF] text-[#034457] text-xs font-bold uppercase tracking-widest py-1.5 px-4 rounded-full shadow">
                  Best value
                </span>
              </div>
              <div className="mb-6 mt-2">
                <h3 className="text-2xl font-bold mb-1">12-month pass</h3>
                <p className="text-white/80 text-sm">For regular travellers. About 20% less than 12 monthly passes.</p>
              </div>
              <div className="mb-6 flex items-end gap-1">
                <span className="text-5xl font-extrabold">{usd(ANNUAL.price)}</span>
                <span className="text-white/80 font-medium mb-2">for 12 months</span>
              </div>
              <ul className="space-y-3.5 mb-8 flex-grow">
                {ANNUAL.perks.map((perk) => (
                  <li key={perk} className="flex items-start">
                    <span className="w-5 h-5 rounded-full bg-white/20 text-white flex items-center justify-center mr-3 shrink-0 mt-0.5">
                      <Check size={13} />
                    </span>
                    {perk}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => handleBuy(ANNUAL.id)}
                disabled={loading}
                className="w-full py-4 px-6 rounded-xl font-bold text-[#034457] bg-white hover:bg-gray-100 transition-colors disabled:opacity-90 disabled:cursor-not-allowed shadow-lg"
              >
                {buyLabel(ANNUAL)}
              </button>
            </div>
          </div>

          <p className="max-w-3xl mx-auto mt-10 text-center text-sm text-gray-500" data-membership-terms="">
            One payment, no automatic renewal: we email you before your pass ends. The member discount comes off the
            Jetsetters service fee on flight bookings, not the airline fare. A pass bought while one is running starts when it ends.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl mx-auto mt-8">
            {[
              { icon: ShieldCheck, label: 'Secure payments', desc: 'SSL-encrypted via ARC Pay' },
              { icon: CalendarCheck, label: 'No auto-charge', desc: 'A prepaid pass, nothing recurring' },
              { icon: Headphones, label: 'Priority support', desc: "Members' bookings handled first" },
            ].map((t) => (
              <div key={t.label} className="flex items-center gap-3 bg-white rounded-2xl border border-gray-100 p-4">
                <span className="w-10 h-10 rounded-full bg-[#055B75]/10 text-[#055B75] flex items-center justify-center shrink-0">
                  <t.icon size={18} />
                </span>
                <div>
                  <div className="font-semibold text-gray-900 text-sm">{t.label}</div>
                  <div className="text-gray-500 text-xs">{t.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Membership;
