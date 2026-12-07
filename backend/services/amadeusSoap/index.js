import logger from '../logger.js';
import { reportError } from '../monitoring.js';
import { isCityCode, resolvePlaces, resolveToIata, searchLocations as searchAirports } from '../airportsIndex.js';
import { getWsConfig } from './config.js';
import { AmadeusSoapError, inspectReply } from './errors.js';
import { mapMasterPricerReply } from './mappers/offer.js';
import { buildMasterPricerBody, SEARCH_RECOMMENDATIONS } from './operations/masterPricer.js';
import { buildInformativePricingBody } from './operations/informativePricing.js';
import { buildFareFamilyDescriptionBody, buildUpsellBody } from './operations/fareFamilies.js';
import { atOrAboveSearchedFare, describeOption, mapFareFamilyDescriptions, mapUpsellReply } from './mappers/fareFamilies.js';
import { DEFAULT_RULE_SECTIONS, buildCheckRulesBody, readCheckRulesReply, ruleBlocks } from './operations/fareRules.js';
import { buildMiniRulesBody } from './operations/miniRules.js';
import { buildRetrieveBody } from './operations/pnr.js';
import { mapMiniRules } from './mappers/miniRules.js';
import { buildFlightInfoBody, readFlightInfoError, readFlightInfoReply } from './operations/flightInfo.js';
import { applyPricingToOffer } from './mappers/pricing.js';
import { attributeTickets } from './mappers/flightOrder.js';
import { cancelBooking, confirmSeats, retrieveBooking, runBookingChain } from './bookingChain.js';
import { arr, unwrapEnvelope } from './parseXml.js';
import { callStateless, withSession } from './session.js';
import {
  cannotTicket, interlineNotAllowed, interlinePairsOf, ticketingCarrierOf,
} from './ticketingCarriers.js';
import { travellerGroupProblem } from '../../../shared/travellerGroup.js';
import { SCHEDULE_CHANGED_REVIEW_REASON } from '../../../shared/reviewQueue.js';
import { farePerTraveller } from '../../../shared/farePerTraveller.js';

const log = logger.child({ svc: 'amadeus-ws' });
// MiniRules is advisory and answered in ~0.2 s on PDT; the results page gives
// up on the whole fare check at 15 s.
const MINI_RULES_TIMEOUT_MS = 4000;
const BOOKED_FEE_TABLE_TIMEOUT_MS = 8000;

/**
 * Flight provider backed by Amadeus Enterprise Web Services.
 *
 * Method names, arguments and return shapes deliberately match the REST service
 * this replaces, so backend/routes/flight.routes.js and both clients are
 * unchanged. Two conventions from that service are preserved exactly, because
 * the routes' error handling depends on them:
 *
 *   - methods the routes wrap in try/catch THROW {success:false, error, code}
 *   - advisory methods RETURN a soft-fail object and never throw
 */

const reportIfAlerting = (error) => {
  if (error instanceof AmadeusSoapError && error.alert) {
    reportError(error, {
      service: 'amadeus-ws',
      // Which environment produced it. Without this a PDT fault and a production
      // fault are indistinguishable in triage, and after cutover both exist at
      // once. The WSAP name is shared by both, so the node is what tells them apart.
      wsap: safeConfigValue('wsap'),
      node: safeConfigValue('node'),
      operation: error.operation,
      amadeusCode: error.amadeusCode,
    });
  }
};

/** A config value, or null - reading config must never break reporting. */
const safeConfigValue = (key) => {
  try { return getWsConfig()[key] ?? null; } catch { return null; }
};

const soapReply = (result) => {
  const { body } = unwrapEnvelope({ Envelope: { Header: {}, Body: result.body } });
  const key = Object.keys(result.body).find((k) => k !== 'Fault');
  return { reply: result.body[key], raw: body };
};

/**
 * Search flights.
 * @throws {AmadeusSoapError} shaped as {success:false, error, code} for the route
 */
const unknownPlace = (text) => new AmadeusSoapError({
  error: `Unknown airport or city: ${text}`,
  code: 400,
  operation: 'Fare_MasterPricerTravelBoardSearch',
});

/**
 * The Master Pricer request for a search: one leg, a round trip, or the legs
 * of a multi-city trip.
 * @throws {AmadeusSoapError} 400 for a place or a group it cannot search
 */
export const searchRequestFor = (params, { currency } = {}) => {
  // The clients send free text as well as codes ("New York", "Delhi"), and the
  // WSAP has no location-search operation, so resolution happens locally.
  const legs = Array.isArray(params.legs) && params.legs.length > 0
    ? params.legs.map((leg) => {
      const from = resolveToIata(leg.from);
      const to = resolveToIata(leg.to);
      if (!from || !to) throw unknownPlace(!from ? leg.from : leg.to);
      return { from, to, departDate: leg.departDate, fromIsCity: isCityCode(from), toIsCity: isCityCode(to) };
    })
    : null;
  // One side of a trip may name several airports ("JFK,EWR"): Master Pricer
  // searches them all at once (depMultiCity, up to 50).
  const fromCodes = legs ? [legs[0].from] : resolvePlaces(params.from ?? params.originLocationCode);
  const toCodes = legs ? [legs[legs.length - 1].to] : resolvePlaces(params.to ?? params.destinationLocationCode);
  if (!fromCodes || !toCodes) throw unknownPlace(!fromCodes ? params.from : params.to);
  const from = fromCodes.join(',');
  const to = toCodes.join(',');
  const placesOf = (codes) => codes.map((code) => ({ code, isCity: isCityCode(code) }));

  // A group Amadeus cannot book together is refused here, in words the customer
  // can act on, rather than sent and answered with a bare 955 or 926.
  const groupProblem = travellerGroupProblem({
    adults: params.adults ?? params.travelers ?? 1,
    children: params.children ?? 0,
    infants: params.infants ?? 0,
  });
  if (groupProblem) {
    throw new AmadeusSoapError({ error: groupProblem, code: 400, operation: 'Fare_MasterPricerTravelBoardSearch' });
  }

  return {
    from,
    to,
    fromIsCity: isCityCode(from),
    toIsCity: isCityCode(to),
    fromPlaces: placesOf(fromCodes),
    toPlaces: placesOf(toCodes),
    departDate: legs ? legs[0].departDate : (params.departDate ?? params.departureDate),
    returnDate: legs ? undefined : (params.returnDate || undefined),
    ...(legs ? { legs } : {}),
    adults: Number(params.adults ?? params.travelers ?? 1) || 1,
    children: Number(params.children ?? 0) || 0,
    infants: Number(params.infants ?? 0) || 0,
    travelClass: params.travelClass,
    nonStop: params.nonStop === true || params.nonStop === 'true',
    includedAirlineCodes: params.includedAirlineCodes,
    excludedAirlineCodes: params.excludedAirlineCodes,
    max: Number(params.max ?? SEARCH_RECOMMENDATIONS) || SEARCH_RECOMMENDATIONS,
    currency,
  };
};

const searchFlights = async (params) => {
  const config = getWsConfig();
  const request = searchRequestFor(params, { currency: config.currency });

  let result;
  try {
    result = await callStateless('Fare_MasterPricerTravelBoardSearch', buildMasterPricerBody(request));
  } catch (error) {
    reportIfAlerting(error);
    throw error;
  }

  const { reply } = soapReply(result);
  const status = inspectReply(reply, 'Fare_MasterPricerTravelBoardSearch');
  const hasFares = arr(reply?.recommendation).length > 0;

  // "No itinerary found" is a successful search with no results. Both clients
  // depend on that staying success:true with an empty array.
  if (status.empty && !hasFares) {
    return { success: true, data: [], meta: { count: 0, source: 'GDS', searchParams: request }, dictionaries: {} };
  }
  // Production sends 9209 NO NDC OFFER FROM SOME NDC PROVIDERS, and warningInfo
  // codes, alongside a full set of fares. Read as a refusal, that blanked most
  // searches on 22 Oct 2026, so a reply with fares is a result and its messages
  // are only logged.
  if (status.error && !hasFares) {
    reportIfAlerting(status.error);
    throw status.error;
  }
  if (status.error) {
    log.warn({ notices: status.error.technicalError }, 'search: fares came with notices from Amadeus');
  }

  const { offers: mapped, dictionaries, currency } = mapMasterPricerReply(reply, { config });

  // A fare plated on a carrier this office cannot ticket is not offered: the
  // customer would pay, we would book, and issuance would refuse the ticket.
  // See ticketingCarriers.js.
  const offers = mapped.filter((offer) => !cannotTicket(offer, config.unticketableCarriers)
    && !interlineNotAllowed(offer, config.interline));
  if (offers.length < mapped.length) {
    const carriers = [...new Set(mapped
      .filter((offer) => cannotTicket(offer, config.unticketableCarriers))
      .map(ticketingCarrierOf))];
    // Named by pair, so a pair that turns out to be fine can be dropped from
    // AMADEUS_WS_INTERLINE_BLOCKED_PAIRS without touching the others.
    const pairs = [...new Set(mapped
      .filter((offer) => interlineNotAllowed(offer, config.interline))
      .flatMap(interlinePairsOf))];
    log.info({
      hidden: mapped.length - offers.length, carriers, interlinePairs: pairs,
    }, 'search: left out fares this office cannot be relied on to ticket');
  }

  return {
    success: true,
    data: offers,
    meta: {
      count: offers.length,
      resultCount: offers.length,
      totalResults: offers.length,
      unticketableHidden: mapped.length - offers.length,
      currency,
      source: 'GDS',
      searchParams: request,
    },
    dictionaries,
  };
};

/**
 * Re-price an offer.
 *
 * The search price is a quote; this is the fare Amadeus will charge, and the
 * two diverge once availability moves. Booking must re-price before ticketing,
 * and /flights/price exists so the UI can show the customer the real number
 * before they pay.
 *
 * Returns the REST flight-offers-pricing envelope the route passes straight
 * through, plus the `included` block /fare-rules reshapes.
 */
/**
 * Refuses an offer this office cannot ticket, before anything is priced.
 *
 * Every pricing that tells a customer "this fare is on sale" has to ask this
 * first: the review page used to rely on the stateless price check alone, so
 * pricing it statefully without these checks would show a flight as bookable
 * that checkout then refuses.
 */
const refuseUnbookable = (offer, config) => {
  // An offer found before its carrier was listed, or from a cached search.
  if (cannotTicket(offer, config.unticketableCarriers)) {
    throw new AmadeusSoapError({
      error: 'This airline cannot be booked with us online - please choose another flight',
      code: 409,
      technicalError: `validating carrier ${ticketingCarrierOf(offer)} is one this office cannot ticket (AMADEUS_WS_UNTICKETABLE_CARRIERS)`,
      operation: 'Fare_InformativePricingWithoutPNR',
    });
  }

  // One airline's stock carrying another's flight. Nothing before payment can
  // tell whether this office holds the agreement - sell and price both succeed
  // and only issuance refuses - so a replayed offer is stopped here too.
  if (interlineNotAllowed(offer, config.interline)) {
    throw new AmadeusSoapError({
      error: 'This itinerary cannot be ticketed as one booking - please choose another flight',
      code: 409,
      technicalError: `interline ticketing not confirmed for ${interlinePairsOf(offer).join(', ')} (AMADEUS_WS_INTERLINE_BLOCKED_PAIRS)`,
      operation: 'Fare_InformativePricingWithoutPNR',
    });
  }
};

/**
 * Filed fare rules for an offer, before any booking exists.
 *
 * Runs informative pricing and Fare_CheckRules in ONE session. CheckRules
 * addresses a fare component of the pricing that preceded it, so the two calls
 * have to share a session — which is exactly what the previous attempt missed
 * when it concluded a committed PNR was required.
 *
 * Falls back to the informative-pricing rule text rather than failing: thin
 * conditions beat none, and this sits on the review page.
 *
 * `refuseUnbookable` makes it a price check as well: the review page takes the
 * customer's price from this session (Amadeus certification review, test case
 * 7: pricing the same offer statelessly beside it was a duplicate), so it has to
 * refuse what priceFlightOffer refuses.
 */
const getFiledFareRules = async (flightOffer, { sections = DEFAULT_RULE_SECTIONS, refuseUnbookable: guard = false } = {}) => {
  const config = getWsConfig();
  const offer = flightOffer?.originalOffer ?? flightOffer;
  const ama = offer?._ama;

  if (!ama?.segments?.length) {
    throw new AmadeusSoapError({
      error: 'This flight can no longer be priced - please search again',
      code: 409,
      technicalError: 'offer is missing _ama; it did not come from this provider',
      operation: 'Fare_CheckRules',
    });
  }

  if (guard) refuseUnbookable(offer, config);

  return withSession(async (ctx) => {
    const pricing = await ctx.call('Fare_InformativePricingWithoutPNR', buildInformativePricingBody({
      paxRefs: ama.paxRefs,
      segments: ama.segments,
      currency: config.currency,
      validatingCarrier: offer.validatingAirlineCodes?.[0],
      fareFamily: ama.fareFamily,
    }));

    const { reply: pricedReply } = soapReply(pricing);
    const status = inspectReply(pricedReply, 'Fare_InformativePricingWithoutPNR');
    if (status.error) {
      reportIfAlerting(status.error);
      throw status.error;
    }
    if (status.empty) throw noFareFound('Fare_InformativePricingWithoutPNR');

    const { offer: pricedOffer, text, priced } = applyPricingToOffer(pricedReply, offer);
    if (!priced) throw noFareFound('Fare_InformativePricingWithoutPNR');
    const filed = [];

    for (const section of sections) {
      try {
        const result = await ctx.call('Fare_CheckRules', buildCheckRulesBody({ ruleSection: section }));
        const { reply } = soapReply(result);
        const inspected = inspectReply(reply, 'Fare_CheckRules');
        if (inspected.error) {
          log.warn({ section, reason: inspected.error.technicalError }, 'Fare_CheckRules section refused');
          continue;
        }
        // The reader's own verdict, which used to be discarded: it reports a
        // refusal this reply carried even where inspectReply found no container
        // it recognised. Dropping it made "the airline filed no penalties" and
        // "Amadeus refused the question" indistinguishable on the panel.
        const { sections: filedSections, error: readError } = readCheckRulesReply(reply);
        if (readError) {
          log.warn({ section, reason: readError }, 'Fare_CheckRules section refused');
          continue;
        }
        filed.push(...filedSections);
      } catch (cause) {
        // One unreadable section must not cost the customer the whole panel.
        log.warn({ section, reason: cause?.technicalError ?? cause?.message }, 'Fare_CheckRules failed');
      }
    }

    let penalties = null;
    try {
      const miniRules = await ctx.call('MiniRule_GetFromRec', buildMiniRulesBody(), { timeoutMs: MINI_RULES_TIMEOUT_MS });
      const { reply: rulesReply } = soapReply(miniRules);
      const inspected = inspectReply(rulesReply, 'MiniRule_GetFromRec');
      if (inspected.error) {
        log.warn({ reason: inspected.error.technicalError }, 'MiniRule_GetFromRec refused');
      } else {
        penalties = mapMiniRules(rulesReply);
      }
    } catch (cause) {
      log.warn({ reason: cause?.technicalError ?? cause?.message }, 'MiniRule_GetFromRec failed');
    }

    return {
      success: true,
      data: {
        type: 'flight-offers-pricing',
        flightOffers: [pricedOffer],
        bookingRequirements: {},
      },
      included: {
        bags: buildBagsIncluded(pricedOffer),
        // Filed rules when we got them, the thinner pricing text when we did
        // not, so the shape the route scrapes never changes.
        'detailed-fare-rules': filed.length > 0
          ? buildFareRulesIncluded(filed.flatMap((section) => ruleBlocks(section.text)))
          : buildFareRulesIncluded(text),
      },
      dictionaries: {},
      filedSections: filed.map((s) => s.code).filter(Boolean),
      penalties,
    };
  });
};

/**
 * Amadeus priced nothing.
 *
 * `inspectReply` reads 931 "no fare found" as an empty *search* - one that
 * succeeded and found nothing - which is right for Master Pricer and wrong
 * here. It carries no `error`, so pricing threw nothing, `applyPricingToOffer`
 * found no pricing group and handed back the untouched search offer, and the
 * customer was shown the price they had searched with as though the airline
 * had confirmed it. Checkout accepted it too, and the order route's pre-sell
 * guard then compared that price against itself and passed.
 *
 * A 409, so checkout reads it as a fare refusal (isFareRefusal) and answers
 * FARE_UNAVAILABLE before the card is charged, rather than "try again".
 */
const noFareFound = (operation) => new AmadeusSoapError({
  error: 'This fare is no longer available - please search again',
  code: 409,
  technicalError: 'pricing returned no fare for the requested itinerary',
  operation,
});

const priceFlightOffer = async (flightOffer) => {
  const config = getWsConfig();
  const offer = flightOffer?.originalOffer ?? flightOffer;
  const ama = offer?._ama;

  if (!ama?.segments?.length) {
    throw new AmadeusSoapError({
      error: 'This flight can no longer be priced - please search again',
      code: 409,
      technicalError: 'offer is missing _ama; it did not come from this provider',
      operation: 'Fare_InformativePricingWithoutPNR',
    });
  }

  refuseUnbookable(offer, config);

  const result = await callStateless('Fare_InformativePricingWithoutPNR', buildInformativePricingBody({
    paxRefs: ama.paxRefs,
    segments: ama.segments,
    currency: config.currency,
    validatingCarrier: offer.validatingAirlineCodes?.[0],
    fareFamily: ama.fareFamily,
  }));

  const { reply } = soapReply(result);
  const status = inspectReply(reply, 'Fare_InformativePricingWithoutPNR');
  if (status.error) {
    reportIfAlerting(status.error);
    throw status.error;
  }
  if (status.empty) throw noFareFound('Fare_InformativePricingWithoutPNR');

  const { offer: pricedOffer, text, priced } = applyPricingToOffer(reply, offer);
  if (!priced) throw noFareFound('Fare_InformativePricingWithoutPNR');

  return {
    success: true,
    data: {
      type: 'flight-offers-pricing',
      flightOffers: [pricedOffer],
      bookingRequirements: {},
    },
    // Shaped exactly as the REST API's `included` block, so the /fare-rules
    // route reshapes and scrapes it unchanged.
    included: {
      bags: buildBagsIncluded(pricedOffer),
      'detailed-fare-rules': buildFareRulesIncluded(text),
    },
    dictionaries: {},
  };
};

/** Checked-bag allowance per segment, in the REST `included.bags` shape. */
const buildBagsIncluded = (offer) => {
  const bags = {};
  const details = offer.travelerPricings?.[0]?.fareDetailsBySegment ?? [];
  details.forEach((detail, index) => {
    const included = detail.includedCheckedBags;
    if (!included) return;
    // A weight allowance is not a piece count. Putting the weight in
    // `quantity` made the UI render "+15 checked bag 15kg" on the fare-rules
    // panel for a 15 KG allowance. Carry each as itself and let the caller
    // decide how to say it.
    bags[String(index + 1)] = {
      quantity: included.quantity,
      weight: included.weight,
      weightUnit: included.weight === undefined ? undefined : (included.weightUnit ?? 'KG'),
      name: included.weight === undefined
        ? 'CHECKED_BAG'
        : `CHECKED_BAG ${included.weight}${included.weightUnit ?? 'KG'}`,
      price: null,
      segmentIds: [detail.segmentId],
    };
  });
  return bags;
};

/**
 * Fare-rule free text in the REST `included['detailed-fare-rules']` shape.
 *
 * Amadeus returns rules as free text, so the route's existing penalty scraper
 * still applies - only the transport changed.
 *
 * Richer text comes from Fare_CheckRules via `getFiledFareRules`, which does
 * not need a booking: pricing and rules share a session and CheckRules
 * addresses the fare component. This helper shapes both the same way, so the
 * scraper cannot tell them apart.
 */
const buildFareRulesIncluded = (text = []) => {
  const descriptions = text
    .filter((entry) => entry.text)
    .map((entry) => ({
      descriptionType: entry.title ?? (/REFUND|PENALT|CANCEL|CHANGE/i.test(entry.text) ? 'PENALTIES' : 'INFORMATION'),
      text: entry.text,
    }));

  return descriptions.length === 0 ? {} : { 1: { fareNotes: { descriptions } } };
};

/**
 * Cheapest fare per date, for the date strip and the fare calendar.
 *
 * Fare_MasterPricerCalendar - the operation designed for this - is in the WSAP
 * and in the agreed scope but returns "OPTION NOT PERMITTED" (code 1006) on
 * this office, so a flexible-date search is not available to us. Until Amadeus
 * enables it, each date is priced with an ordinary search.
 *
 * That conclusion was re-tested against the 20.2 schema and the live WSAP
 * rather than assumed, because the same reasoning was wrong about
 * FOP_CreateFormOfPayment: there, an invariant rejection turned out to be one
 * element of ours, not their configuration.
 *
 * Every element we send is a valid root child in sequence order, and the
 * rejection does not move across eight request shapes - one-way, round trip,
 * dayInterval 1 and 3, two routes, and a bare request carrying no
 * paxReference, no fareOptions and no date range at all. What makes this
 * different from the FOP case is that MasterPricerCalendar has NO mandatory
 * root elements, so there is no always-present element that could be the
 * hidden culprit. The error also names an option rather than data.
 *
 * Amadeus's own 20.2 technical reference settles it. Its error codeset
 * enumerates every request-level error this interface raises and runs
 * 1000, 1001, 1002, 1003, 1004, 1005, then 1007 - 1006 is a deliberate gap.
 * The reference also documents the errors a malformed calendar request WOULD
 * produce, 935 "Invalid range of date option" and 979 "Specify range of dates
 * in calendar", and we get neither. So 1006 is not something this operation
 * says about a request; it comes from the layer that decides what the office
 * is allowed to call.
 *
 * MPTBS is not a substitute, which is worth recording so it is not retried.
 * It accepts `rangeOfDate`, and `rangeQualifier C` with `dayInterval 1` is
 * even accepted on this office - but the reply comes back carrying ONLY the
 * target date, with fewer recommendations rather than more dates. It is a
 * within-day flexibility filter, not a date spread. `dayInterval` above 1 is
 * refused with 935 "Invalid range of dates option".
 *
 * Amadeus saying otherwise would change this; nothing in our own code has been
 * able to.
 *
 * That is the fan-out the old REST code did, with two differences that make it
 * safe: the date count is capped, and results are cached, so a customer paging
 * a calendar cannot turn one page view into thirty GDS calls. The transport's
 * semaphore bounds concurrency on top of that.
 */
const MAX_CALENDAR_DATES = 10;

/**
 * Choose which dates to price when the caller asks for more than the cap.
 *
 * Taking the first N silently blanked the rest of the month: the fare calendar
 * posts all 31 days, so days 11-31 came back with no price at all while the
 * first ten looked fine. Spreading the sample evenly across the requested range
 * gives every part of the month a price, and the UI can interpolate between
 * them - which is what the other calendar component already does client-side.
 *
 * Past dates are dropped first: they cannot be priced, and spending cap slots
 * on them costs a live GDS call each.
 */
/**
 * Today as the office keeps it, not as UTC does.
 *
 * `new Date().toISOString().slice(0,10)` is the UTC date, and neither the
 * office's calendar nor the customer's is UTC. A Los Angeles customer at 18:00
 * on 15 Oct is already 16 Oct in UTC, so the date strip silently dropped 15 Oct
 * - while `/search` would still happily sell that date, because
 * searchDateProblem deliberately allows a day of slack. The two validators
 * disagreed by design in one place and by accident here. Same family as the
 * cancelBooking timezone bug.
 */
const officeCalendarToday = () => {
  const zone = getWsConfig().officeTimeZone;
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: zone });
  } catch {
    log.warn({ zone }, 'unusable office time zone; measuring the calendar against UTC');
    return new Date().toISOString().slice(0, 10);
  }
};

const sampleDates = (dates, cap = MAX_CALENDAR_DATES) => {
  const today = officeCalendarToday();
  const usable = [...new Set(dates)].filter((d) => d && d >= today).sort();
  if (usable.length <= cap) return usable;

  const step = (usable.length - 1) / (cap - 1);
  const picked = new Set();
  for (let i = 0; i < cap; i += 1) picked.add(usable[Math.round(i * step)]);
  return [...picked];
};

const plusDays = (isoDate, days) => {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const priceDates = async (params, dates) => {
  const wanted = sampleDates(dates);
  const prices = {};
  const pricesEach = {};
  const cheapestOf = (values) => {
    const finite = values.filter(Number.isFinite);
    return finite.length > 0 ? Math.min(...finite) : null;
  };

  const results = await Promise.allSettled(wanted.map(async (date) => {
    const result = await searchFlights({
      ...params,
      departDate: date,
      returnDate: Number.isInteger(params.stayDays) ? plusDays(date, params.stayDays) : undefined,
      max: 5,
    });
    return {
      date,
      price: cheapestOf(result.data.map((offer) => Number(offer.price?.total) || NaN)),
      each: cheapestOf(result.data.map((offer) => farePerTraveller(offer).each ?? NaN)),
    };
  }));

  for (const outcome of results) {
    // A single unpriceable date must not fail the whole strip; the UI simply
    // shows no price for it.
    if (outcome.status === 'fulfilled' && outcome.value.price !== null) {
      prices[outcome.value.date] = outcome.value.price;
      if (outcome.value.each !== null) pricesEach[outcome.value.date] = outcome.value.each;
    }
  }

  return { prices, pricesEach, requested: wanted.length, capped: wanted.length < [...new Set(dates)].filter(Boolean).length };
};

/** Backs /flights/date-prices and /flights/calendar-prices. */
const getCalendarPrices = async ({ dates = [], ...params }) => {
  if (!Array.isArray(dates) || dates.length === 0) {
    return { success: false, prices: {}, error: 'dates are required' };
  }

  try {
    const { prices, pricesEach, capped, requested } = await priceDates(params, dates);
    const values = Object.values(prices);
    const valuesEach = Object.values(pricesEach);

    // Nothing priced is not a result worth keeping. Each date is priced under
    // Promise.allSettled, so a total WSAP outage looks like "every date came
    // back empty" rather than an error - and `withCache` stores any non-null
    // value, which pinned the empty strip in Redis for TTL.FLIGHT_CALENDAR
    // (6 hours) and served it to every visitor until it expired. Returning
    // null tells withCache there is nothing to store.
    if (values.length === 0 && requested > 0) return null;

    return {
      success: true,
      prices,
      dateWisePrices: prices,
      lowestPrice: values.length > 0 ? Math.min(...values) : null,
      pricesEach,
      lowestPriceEach: valuesEach.length > 0 ? Math.min(...valuesEach) : null,
      currency: getWsConfig().currency,
      capped,
    };
  } catch (error) {
    // Rethrow rather than returning a falsy-but-truthy object. The routes wrap
    // this in `withCache`, which caches any non-null value - so returning
    // `{success:false}` here pinned one transient WSAP failure into the cache
    // for TTL.FLIGHT_CALENDAR (6 hours) and every visitor got the empty strip
    // until it expired. Throwing lets the route answer honestly and leaves the
    // cache empty for the next attempt.
    log.warn({ err: error.message }, 'calendar pricing failed');
    throw error;
  }
};

/**
 * Cheapest departure dates around a date.
 *
 * The REST equivalent scanned a whole range server-side. Without
 * Fare_MasterPricerCalendar that is not possible here, so this samples a small
 * window rather than pretending to cover a month.
 */
const getCheapestFlightDates = async (origin, destination, options = {}) => {
  const { departureDate } = options;
  if (!departureDate) return { success: false, data: [], error: 'departureDate is required' };

  const anchor = new Date(`${departureDate}T00:00:00Z`);
  const dates = [-2, -1, 0, 1, 2, 3, 4].map((offset) => {
    const d = new Date(anchor);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
    // Office-local, for the same reason as sampleDates: measured against UTC
    // this dropped a date the search would still sell.
  }).filter((d) => d >= officeCalendarToday());

  const result = await getCalendarPrices({
    from: origin, to: destination, adults: 1, dates,
  });
  // null is getCalendarPrices saying no date priced (so withCache stores
  // nothing). Read as an object it threw a TypeError, which withCache took for
  // a cache fault and answered by running every live search a second time.
  if (!result?.success) {
    return { success: false, data: [], error: result?.error ?? 'no fare could be priced for these dates' };
  }

  const currency = result.currency;
  return {
    success: true,
    data: Object.entries(result.prices)
      // No returnDate: this samples departure dates only. A round-trip
      // calendar needs Fare_MasterPricerCalendar, which this WSAP bars (1006).
      .map(([date, price]) => ({
        departureDate: date,
        price: { total: price.toFixed(2), currency },
      }))
      .sort((a, b) => Number(a.price.total) - Number(b.price.total)),
    meta: { count: Object.keys(result.prices).length, sampled: dates.length },
  };
};

/** Airport/city autocomplete. Never throws - the route soft-fails on error. */
const searchLocations = (keyword, subType = 'CITY,AIRPORT', options = {}) => {
  try {
    return searchAirports(keyword, subType, options);
  } catch (error) {
    log.warn({ err: error.message }, 'airport lookup failed');
    return { success: false, error: 'Airport lookup unavailable', data: [] };
  }
};

/**
 * Create a flight order - the booking chain.
 *
 * Takes the REST-shaped order payload the route already builds, so nothing in
 * the request contract changes. `options` carries what the GDS chain needs and
 * REST never had: the reference the payment was captured under, the fare the
 * customer was quoted, and a callback that persists the PNR the moment it
 * exists rather than at the end of the chain.
 *
 * @throws {BookingChainError} carrying `committed`, which decides whether the
 *   caller may refund: before the PNR is committed a refund is the honest
 *   outcome, after it a refund would leave the customer holding a booking they
 *   are no longer paying for.
 */
const createFlightOrder = async (orderData, options = {}) => {
  const payload = orderData?.data ?? orderData ?? {};
  const offer = payload.flightOffers?.[0];

  // The chain re-checks this, but failing here keeps a malformed request from
  // reaching a mutating call at all.
  if (!offer) {
    throw new AmadeusSoapError({ error: 'A flight offer is required to book', code: 400, operation: 'createFlightOrder' });
  }

  const travelers = (payload.travelers ?? []).map((traveler) => ({
    id: traveler.id,
    firstName: traveler.name?.firstName ?? traveler.firstName,
    lastName: traveler.name?.lastName ?? traveler.lastName,
    gender: traveler.gender,
    dateOfBirth: traveler.dateOfBirth,
    // The fare type the review page booked this traveller on. Without it the
    // chain assigns types by position, so whoever is typed second in a one
    // adult + one child search becomes the child.
    ptc: traveler.ptc,
    // Carried through for SSR DOCS. Dropping it here is what left every
    // international booking unticketable.
    documents: traveler.documents,
    // Asked of the airline as SSR WCHR. The review page offered the box and the
    // request went nowhere: no SSR, no email, nothing staff could see.
    requiresWheelchair: traveler.requiresWheelchair === true,
  }));

  const contactSource = payload.contacts?.[0] ?? payload.travelers?.[0]?.contact ?? {};
  const phone = contactSource.phones?.[0];
  const contact = {
    email: contactSource.emailAddress ?? contactSource.email,
    phone: phone ? `${phone.countryCallingCode ?? ''}${phone.number ?? ''}`.trim() : undefined,
  };

  const result = await runBookingChain({
    offer,
    travelers,
    contact,
    bookingReference: options.bookingReference,
    // The FARE the customer was quoted - not what they were charged, which
    // includes an admin service fee Amadeus knows nothing about.
    expectedTotal: options.expectedTotal ?? Number(offer.price?.total) ?? undefined,
    // What ARC actually captured, read server-side from the booking row by the
    // route. Lets the chain refuse to ticket a fare the customer underpaid.
    paidAmount: options.paidAmount,
    // The total checkout verified and charged for this fare, when there is one:
    // the payment floor is then exactly that, not a ratio of the fare.
    verifiedChargeTotal: options.verifiedChargeTotal,
    // Asked just before the PNR is committed: does this request still hold the
    // booking? See holdChainClaim in the order route.
    beforeCommit: options.beforeCommit,
    onCommitted: options.onCommitted,
    // The itinerary touches the United States (Secure Flight): see buildDocsFreetext.
    secureFlight: options.secureFlight === true,
  });

  // A segment the airline changed was accepted with change advice (TK). It
  // was only a log line: the customer kept the searched times on the
  // booking, the email and the e-ticket, and could miss a retimed flight.
  const scheduleChange = result.scheduleChanged
    ? { reason: SCHEDULE_CHANGED_REVIEW_REASON, statuses: result.scheduleChanged, at: new Date().toISOString() }
    : null;
  // The chain's own flag - the ticket numbers it could not read back - stays
  // on top, where ticket sync looks for it, with the schedule change kept
  // under it (`previous`). Picking one dropped the schedule change, and once
  // ticket sync resolved the numbers nobody ever learnt the flight was
  // retimed. The desk and the alarm find it under the numbers flag
  // (shared/reviewQueue.js scheduleChangeOf), and ticket sync lifts it back on
  // top when it settles the numbers.
  const chainFlag = result.order?.needsReview ?? null;
  const needsReview = chainFlag && scheduleChange ? { ...chainFlag, previous: scheduleChange } : chainFlag ?? scheduleChange;

  return {
    success: true,
    data: result.order,
    pnr: result.pnr,
    orderId: result.pnr,
    // Read by the route's tripwire, which refunds anything containing "MOCK".
    // These two values are the only modes this provider can ever return.
    mode: result.ticketed ? 'LIVE_GDS_BOOKING' : 'LIVE_GDS_BOOKING_UNTICKETED',
    ticketed: result.ticketed,
    needsReview,
    // Against the travellers the booking stores, by their own ids. A ticket
    // names a PNR tattoo, not a traveller - and an infant's names its adult's -
    // so it is matched through the PNR's own passenger list (attributeTickets).
    tickets: attributeTickets(result.tickets, result.order?.travelers, travelers),
    airlineLocators: result.order?.airlineLocators ?? [],
    gds: {
      wsap: getWsConfig().wsap,
      node: getWsConfig().node,
      officeId: getWsConfig().officeId,
      sessionId: result.sessionId,
      ticketed: result.ticketed,
      queued: result.queued,
      tst_refs: result.tstRefs,
      last_ticketing_date: result.lastTicketingDate,
      priced_total: result.priced.total,
      priced_currency: result.priced.currency,
    },
    message: result.ticketed
      ? 'Flight booked and ticketed'
      : 'Flight booked; ticket issuance is pending',
  };
};

/** Read a booking back by record locator. */
const getFlightOrderDetails = async (recordLocator) => {
  const order = await retrieveBooking(recordLocator);
  return { success: true, data: order, pnr: order.id };
};

/**
 * Cancel a booking.
 *
 * Signature kept as-is: operations.handlers.js:99 calls this positionally as
 * part of the shared cancel orchestrator, which also handles the ARC refund.
 */
const cancelFlightOrder = async (recordLocator) => {
  const result = await cancelBooking(recordLocator);
  return {
    success: true,
    hadTickets: result.hadTickets,
    voided: result.voided,
    // Ticket numbers that outlived their same-day void window. The customer is
    // still refunded, but that value sits with the airline and has to be
    // reclaimed under its fare rules - it is not settled by cancelling.
    requiresAirlineRefund: result.requiresAirlineRefund ?? [],
    message: result.voided
      ? 'Booking cancelled and tickets voided'
      : (result.hadTickets
        ? 'Booking cancelled; ticket refund follows the airline fare rules'
        : 'Booking cancelled'),
  };
};

/**
 * Operations this WSAP is not entitled to.
 *
 * Returning a soft-fail rather than throwing matches what the routes already do
 * for these endpoints, so the UI degrades silently instead of erroring. The
 * `reason` makes the cause visible in a network trace rather than looking like
 * an empty result. Entitlements are a kickoff question; if granted, these
 * become real implementations without touching the routes.
 */
const notEntitled = (what) => ({ success: false, data: [], reason: 'not_available', error: `${what} is not available on this account` });

/**
 * Schedule for one flight on one date.
 *
 * Advisory: the date strip and status widget show nothing rather than erroring
 * if this fails, which is the disposition the route already expects.
 */
const getFlightStatus = async (carrier, flightNumber, date) => {
  try {
    const result = await callStateless(
      'Air_FlightInfo',
      buildFlightInfoBody({ carrier, flightNumber, date }),
    );
    const { reply } = soapReply(result);

    // "Not scheduled that day" arrives as a responseError, not a fault. An
    // empty answer is the correct one - the flight does not exist on that date.
    const failure = readFlightInfoError(reply);
    if (failure) {
      log.info({ carrier, flightNumber, date, code: failure.code }, 'no schedule for this flight');
      return { success: true, data: [], meta: { count: 0, reason: failure.text || 'not scheduled' } };
    }

    const legs = readFlightInfoReply(reply);
    return { success: true, data: legs, meta: { count: legs.length } };
  } catch (error) {
    log.warn({ carrier, flightNumber, date, err: error.technicalError ?? error.message }, 'flight status lookup failed');
    return { success: false, data: [], error: 'Flight status is unavailable' };
  }
};

const getSeatMaps = async () => notEntitled('Seat map');
// 16008 UPSELL NOT AVAILABLE FOR THESE CARRIERS: the airline files no fare
// families (SpiceJet and Hahn Air DEL-BOM on PDT, 5 Oct 2026). Not a failure.
const UPSELL_NOT_FILED = '16008';

/**
 * The airline's fare families for an offer, each priced and described, in one
 * session: Fare_PriceUpsellWithoutPNR, then Fare_GetFareFamilyDescription
 * (Amadeus's "Upsell after Shopping" flow).
 *
 * Advisory, so it never throws. A flight without fare families answers with no
 * options; a description that fails leaves the options bookable, unlabelled.
 */
const getBrandedFareUpsell = async (flightOffer) => {
  const config = getWsConfig();
  const offer = flightOffer?.originalOffer ?? flightOffer;
  const ama = offer?._ama;
  if (!ama?.segments?.length || !ama?.paxRefs?.length) {
    return { success: false, data: [], reason: 'not_from_this_provider' };
  }
  try {
    refuseUnbookable(offer, config);
  } catch (error) {
    return { success: false, data: [], reason: 'not_bookable', error: error.error };
  }

  try {
    return await withSession(async (ctx) => {
      const { reply } = soapReply(await ctx.call('Fare_PriceUpsellWithoutPNR', buildUpsellBody({
        paxRefs: ama.paxRefs,
        segments: ama.segments,
        currency: config.currency,
        validatingCarrier: offer.validatingAirlineCodes?.[0],
      })));
      const status = inspectReply(reply, 'Fare_PriceUpsellWithoutPNR');
      if (status.empty || status.error?.amadeusCode === UPSELL_NOT_FILED) return { success: true, data: [], dictionaries: {} };
      if (status.error) {
        reportIfAlerting(status.error);
        throw status.error;
      }

      const mapped = mapUpsellReply(reply, offer);
      const options = atOrAboveSearchedFare(mapped, offer);
      if (options.length < mapped.length) {
        log.info({
          carrier: ama.segments[0]?.marketingCarrier,
          searched: offer.price?.grandTotal ?? offer.price?.total,
          leftOut: mapped.filter((option) => !options.includes(option)).map((option) => `${option._ama?.fareFamily} ${option.price?.total}`),
        }, 'fare families under the searched fare left out');
      }
      if (options.length === 0) return { success: true, data: [], dictionaries: {} };

      const requests = [...new Map(options
        .map((option) => option.fareFamilyDescriptionRequest)
        .filter((request) => request?.family && request.carrier && request.origin && request.destination)
        .map((request) => [`${request.family}|${request.carrier}`, request])).values()];
      let descriptions = new Map();
      if (requests.length > 0) {
        try {
          const { reply: described } = soapReply(await ctx.call('Fare_GetFareFamilyDescription', buildFareFamilyDescriptionBody(requests)));
          const describedStatus = inspectReply(described, 'Fare_GetFareFamilyDescription');
          if (describedStatus.ok) descriptions = mapFareFamilyDescriptions(described, requests);
          else log.warn({ reason: describedStatus.error?.technicalError ?? 'empty' }, 'fare family description refused');
        } catch (error) {
          log.warn({ reason: error?.technicalError ?? error?.message }, 'fare family description failed');
        }
      }

      return { success: true, data: options.map((option) => describeOption(option, descriptions)), dictionaries: {} };
    });
  } catch (error) {
    log.warn({ reason: error?.technicalError ?? error?.message }, 'fare family upsell failed');
    return { success: false, data: [], reason: 'upsell_failed', error: error?.error ?? 'Fare options are temporarily unavailable' };
  }
};
const getFlightAvailabilities = async () => notEntitled('Availability search');
const getFlightInspirations = async () => notEntitled('Flight inspiration');
const getFlightPriceAnalysis = async () => notEntitled('Price analysis');
const getMostBookedDestinations = async () => ({ ...notEntitled('Travel analytics'), fallback: true });
const getMostTraveledDestinations = getMostBookedDestinations;
const getBusiestTravelPeriod = getMostBookedDestinations;

const getBookedFeeTable = async (recordLocator) => withSession(async (ctx) => {
  const retrieved = await ctx.call('PNR_Retrieve', buildRetrieveBody(recordLocator), { timeoutMs: BOOKED_FEE_TABLE_TIMEOUT_MS });
  if (!inspectReply(soapReply(retrieved).reply, 'PNR_Retrieve').ok) return null;

  const rules = await ctx.call('MiniRule_GetFromRec', buildMiniRulesBody({ record: 'TST' }), { timeoutMs: BOOKED_FEE_TABLE_TIMEOUT_MS });
  const { reply } = soapReply(rules);
  const inspected = inspectReply(reply, 'MiniRule_GetFromRec');
  if (!inspected.ok) {
    log.warn({ reason: inspected.error?.technicalError ?? 'empty' }, 'MiniRule_GetFromRec refused for a booked record');
    return null;
  }
  const penalties = mapMiniRules(reply);
  // On a booking, cat 5's last day is the ticketing deadline, not a day to book by.
  return penalties ? { ...penalties, bookBy: null } : null;
});

export default {
  searchFlights,
  searchLocations,

  // Not entitled on this WSAP - soft-fail, matching the routes' existing shape.
  getSeatMaps,
  getBrandedFareUpsell,
  getFlightAvailabilities,
  getFlightInspirations,
  getFlightPriceAnalysis,
  getMostBookedDestinations,
  getMostTraveledDestinations,
  getBusiestTravelPeriod,

  priceFlightOffer,
  confirmSeats,
  getFiledFareRules,
  getBookedFeeTable,
  getCalendarPrices,
  getCheapestFlightDates,

  createFlightOrder,
  getFlightOrderDetails,
  cancelFlightOrder,
  getFlightStatus,
};

export { searchFlights, searchLocations, priceFlightOffer };
