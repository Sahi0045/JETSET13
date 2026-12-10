import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Building2, ChevronDown, Coins, Crown, Mail, Package, Phone, Search, Ship, Sparkles, Users } from 'lucide-react';

const Kicker = ({ children, className = '' }) => (
  <p className={`kicker text-brand-teal mb-5 ${className}`}>{children}</p>
);

const STEPS = [
  { icon: Search, title: 'Search live fares', text: 'Compare fares from the airlines, live through Amadeus, for one way, round trip or multi-city.' },
  { icon: BadgeCheck, title: 'Seat confirmed, then you pay', text: 'We confirm your seat with the airline before your card is charged. The platform fee is shown first.' },
  { icon: Mail, title: 'E-ticket in minutes', text: 'Your e-ticket and receipt arrive by email in minutes, and the trip is saved in My Trips.' },
];

export function HowItWorks() {
  return (
    <section className="bg-ivory pt-6 md:pt-10 pb-10 md:pb-14" aria-labelledby="how-it-works-heading">
      <div className="container mx-auto px-4">
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <Kicker>How booking works</Kicker>
          <h2 id="how-it-works-heading" className="font-grotesk font-semibold text-ink text-3xl md:text-5xl tracking-tight leading-[1.08]">
            Three steps to your seat
          </h2>
        </div>
        <ol className="grid gap-5 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="relative rounded-[1.5rem] border border-sand bg-white/80 p-7 shadow-sm">
              <span className="absolute right-6 top-5 font-grotesk text-5xl font-semibold text-brand-teal/10" aria-hidden="true">{index + 1}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-teal/10 text-brand-teal">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-grotesk text-xl font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-neutral-600 leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function RewardsBand() {
  return (
    <section className="bg-ivory pb-16 md:pb-20" aria-label="Membership and Jet Coins">
      <div className="container mx-auto px-4">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-[1.5rem] p-8 md:p-10 text-white" style={{ background: 'linear-gradient(155deg, #034457 0%, #055B75 55%, #0890BC 120%)' }}>
            <Crown className="absolute -right-6 -bottom-6 h-40 w-40 text-white/10" aria-hidden="true" />
            <p className="kicker text-brand-sky mb-4">Jetsetters Membership</p>
            <h3 className="font-grotesk text-3xl md:text-4xl font-semibold leading-tight max-w-[18ch]">Save on every flight you book with us</h3>
            <ul className="mt-5 space-y-2 text-white/85">
              <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand-sky" aria-hidden="true" /> 5–10% off our service fee</li>
              <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand-sky" aria-hidden="true" /> Priority support</li>
            </ul>
            <Link to="/membership" className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink transition-colors hover:bg-brand-sky hover:text-white">
              See membership plans <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="relative overflow-hidden rounded-[1.5rem] border border-sand bg-white p-8 md:p-10">
            <Coins className="absolute -right-6 -bottom-6 h-40 w-40 text-brand-teal/[0.07]" aria-hidden="true" />
            <p className="kicker text-brand-teal mb-4">Jet Wallet</p>
            <h3 className="font-grotesk text-3xl md:text-4xl font-semibold leading-tight text-ink max-w-[18ch]">Earn Jet Coins on every flight</h3>
            <p className="mt-5 text-neutral-600 leading-relaxed max-w-md">
              Earn 1 coin for every $1 you pay for flights, and use them at checkout on your next trip. 100 Jet Coins = $1.
            </p>
            <Link to="/signup" className="mt-7 inline-flex items-center gap-2 rounded-full bg-brand-teal px-6 py-3 font-semibold text-white transition-colors hover:bg-[#034457]">
              Create a free account <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

const SERVICES = [
  { icon: Ship, title: 'Cruises', text: 'Our cruise team plans and books your sailing by phone.', action: { href: 'tel:+18775387380', label: 'Call (877) 538-7380' } },
  { icon: Building2, title: 'Hotels', text: 'Hotel booking is on its way to Jetsetters.', badge: 'Coming soon' },
  { icon: Package, title: 'Holiday packages', text: 'Flights and stays together, in one booking.', badge: 'Coming soon' },
  { icon: Users, title: 'Groups & custom trips', text: 'Tell us the plan and we send you a quote.', action: { to: '/request', label: 'Request a quote' } },
];

export function MoreFromJetsetters() {
  return (
    <section className="bg-ivory pb-16 md:pb-20" aria-labelledby="more-heading">
      <div className="container mx-auto px-4">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <Kicker>Beyond flights</Kicker>
          <h2 id="more-heading" className="font-grotesk font-semibold text-ink text-3xl md:text-5xl tracking-tight leading-[1.08]">
            More from Jetsetters
          </h2>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map(({ icon: Icon, title, text, badge, action }) => (
            <div key={title} className="flex flex-col rounded-[1.5rem] border border-sand bg-white/80 p-6">
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-teal/10 text-brand-teal">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                {badge && <span className="rounded-full bg-brand-sky/15 px-3 py-1 text-xs font-semibold text-brand-teal">{badge}</span>}
              </div>
              <h3 className="mt-5 font-grotesk text-lg font-semibold text-ink">{title}</h3>
              <p className="mt-1.5 flex-1 text-sm text-neutral-600 leading-relaxed">{text}</p>
              {action?.href && (
                <a href={action.href} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-teal hover:underline">
                  <Phone className="h-4 w-4" aria-hidden="true" /> {action.label}
                </a>
              )}
              {action?.to && (
                <Link to={action.to} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-teal hover:underline">
                  {action.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export const HOME_FAQS = [
  { q: 'When is my card charged?', a: 'Only after we confirm your seat with the airline. If the airline cannot confirm the seat, your card is not charged.' },
  { q: 'How fast do I get my ticket?', a: 'Your e-ticket and receipt are emailed in minutes after payment. You can also open the trip in My Trips.' },
  { q: 'Are there any fees?', a: 'Fares come from the airline. We add a platform fee, and it is shown before you pay.' },
  { q: 'Can I cancel my flight?', a: 'Yes, in My Trips. Until midnight US Pacific time on the day you book, the airline fare is refunded to you; our platform fee is kept. After that, the airline\'s fare rules apply, and our support team helps you.' },
  { q: 'Which currency do I pay in?', a: 'You pay in US dollars. Prices in other currencies are shown for reference.' },
  { q: 'Can I book cruises, hotels or packages?', a: 'Cruises are booked by phone with our cruise team at (877) 538-7380. Hotels and holiday packages are coming soon.' },
];

export function HomeFAQ() {
  return (
    <section className="bg-ivory pb-16 md:pb-20" aria-labelledby="home-faq-heading">
      <div className="container mx-auto px-4">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <Kicker>Good to know</Kicker>
            <h2 id="home-faq-heading" className="font-grotesk font-semibold text-ink text-3xl md:text-5xl tracking-tight leading-[1.08]">
              Questions, answered
            </h2>
            <p className="mt-5 text-neutral-600 text-lg leading-relaxed max-w-md">
              Something else on your mind? Call <a href="tel:+18775387380" className="font-semibold text-brand-teal whitespace-nowrap">(877) 538-7380</a> or
              email <a href="mailto:support@jetsetterss.com" className="font-semibold text-brand-teal">support@jetsetterss.com</a>.
            </p>
            <Link to="/faqs" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand-teal hover:underline">
              See all FAQs <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="divide-y divide-sand rounded-[1.5rem] border border-sand bg-white/80">
            {HOME_FAQS.map(({ q, a }) => (
              <details key={q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-grotesk text-lg font-semibold text-ink">
                  {q}
                  <ChevronDown className="h-5 w-5 flex-shrink-0 text-brand-teal transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-3 text-neutral-600 leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
