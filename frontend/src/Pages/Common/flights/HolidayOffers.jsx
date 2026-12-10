import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Gift } from 'lucide-react';
import { endpoints } from '../../../config/api-src';

export async function fetchHolidayOffers() {
  const res = await fetch(endpoints.homePromotions);
  if (!res.ok) throw new Error(`Holiday offers unavailable (${res.status})`);
  const body = await res.json();
  return Array.isArray(body?.data) ? body.data : [];
}

const isExternal = (url) => /^https:\/\//i.test(url || '');

function OfferAction({ offer, onSelectDestination, className, children }) {
  if (offer.destination_code && onSelectDestination) {
    return <button type="button" onClick={() => onSelectDestination(offer.destination_code)} className={className}>{children}</button>;
  }
  if (isExternal(offer.cta_url)) {
    return <a href={offer.cta_url} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
  }
  return <Link to={offer.cta_url || '/flights'} className={className}>{children}</Link>;
}

function OfferCard({ offer, featured, onSelectDestination }) {
  return (
    <article className={`group relative isolate flex overflow-hidden rounded-[1.5rem] shadow-large ${featured ? 'min-h-[440px] md:min-h-[560px]' : 'min-h-[270px]'}`}>
      <img
        src={offer.image_url}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#092128]/95 via-[#092128]/45 via-45% to-[#092128]/10" aria-hidden="true"></div>
      <div className="flex w-full flex-col justify-end p-6 md:p-8">
        {offer.badge && (
          <span className="mb-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-brand-teal">
            <Gift className="h-3.5 w-3.5" aria-hidden="true" /> {offer.badge}
          </span>
        )}
        <h3 className={`mt-6 font-grotesk font-semibold text-white leading-tight tracking-tight ${featured ? 'text-3xl md:text-5xl' : 'text-2xl md:text-[1.75rem]'}`}>{offer.title}</h3>
        {offer.subtitle && <p className={`mt-2 text-white/85 leading-relaxed ${featured ? 'text-base md:text-lg max-w-lg' : 'text-sm max-w-md line-clamp-2'}`}>{offer.subtitle}</p>}
        <OfferAction
          offer={offer}
          onSelectDestination={onSelectDestination}
          className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-brand-sky hover:text-white"
        >
          {offer.cta_label || 'Find flights'} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </OfferAction>
      </div>
    </article>
  );
}

/**
 * Holiday ads from Admin > Holiday offers. Only offers that are on and inside
 * their dates come from the server; with none, the section is not shown.
 */
export default function HolidayOffers({ onSelectDestination }) {
  const { data: offers = [] } = useQuery({ queryKey: ['homePromotions'], queryFn: fetchHolidayOffers, staleTime: 60_000, retry: 1 });
  if (offers.length === 0) return null;
  const [first, ...rest] = offers.slice(0, 5);

  return (
    <section className="bg-ivory pt-6 md:pt-10 pb-12 md:pb-16" aria-labelledby="holiday-offers-heading">
      <div className="container mx-auto px-4">
        <div className="text-center max-w-2xl mx-auto mb-10 md:mb-12">
          <p className="kicker text-brand-teal mb-5">Holiday offers</p>
          <h2 id="holiday-offers-heading" className="font-grotesk font-semibold text-ink text-3xl md:text-5xl tracking-tight leading-[1.08] text-balance">
            Celebrate somewhere new
          </h2>
        </div>
        <div className={`grid gap-5 ${rest.length ? 'md:grid-cols-2' : ''}`}>
          <OfferCard offer={first} featured onSelectDestination={onSelectDestination} />
          {rest.length > 0 && (
            <div className={`grid gap-5 ${rest.length > 2 ? 'sm:grid-cols-2' : ''}`}>
              {rest.map((offer) => <OfferCard key={offer.id} offer={offer} onSelectDestination={onSelectDestination} />)}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
