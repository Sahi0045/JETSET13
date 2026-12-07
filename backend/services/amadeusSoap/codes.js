/**
 * SOAP actions, body namespaces and the error catalogue for WSAP 1ASIWJETJEC.
 *
 * Every value here is taken from the WSAP's own WSDL, not from documentation:
 * the operation versions are baked into the action strings, so a production
 * WSAP shipping different versions is a change to this file plus a fixture
 * re-record. Nothing else in the client hardcodes an operation version.
 */

const ACTION_PREFIX = 'http://webservices.amadeus.com/';
const BODY_NS_PREFIX = 'http://xml.amadeus.com/';

/** operation name -> the version suffix shared by its action and body namespace */
const SUFFIXES = Object.freeze({
  Fare_MasterPricerTravelBoardSearch: 'FMPTBQ_24_6_1A',
  Fare_MasterPricerCalendar: 'FMPCAQ_20_2_1A',
  Fare_InformativePricingWithoutPNR: 'TIPNRQ_24_3_1A',
  // Entitled and declared, but nothing calls it. Worth knowing what it is for:
  // with the RLA option it prices the LOWEST AVAILABLE fare rather than the
  // classes the offer was found in — Amadeus describes it as "useful if you
  // are not sure if the requested fare is available".
  //
  // That is precisely the gap between search and sell. Today a fare that has
  // gone by the time we sell it surfaces as UC/NO from
  // Air_SellFromRecommendation, which is AFTER the customer has paid, so it
  // costs a refund and a failed booking. Re-pricing here would catch it on the
  // review page instead. Adding it is a product decision, not a defect: it
  // means showing a customer a different price from the one they clicked.
  Fare_InformativeBestPricingWithoutPNR: 'TIBNRQ_23_1_1A',
  Fare_CheckRules: 'FARQNQ_07_1_1A',
  Air_FlightInfo: 'FLIREQ_07_1_1A',
  Air_SellFromRecommendation: 'ITAREQ_05_2_IA',
  PNR_AddMultiElements: 'PNRADD_22_1_1A',
  Fare_PricePNRWithBookingClass: 'TPCBRQ_24_3_1A',
  Ticket_CreateTSTFromPricing: 'TAUTCQ_04_1_1A',
  FOP_CreateFormOfPayment: 'TFOPCQ_19_2_1A',
  DocIssuance_IssueTicket: 'TTKTIQ_15_1_1A',
  Queue_PlacePNR: 'QUQPCQ_03_1_1A',
  PNR_Retrieve: 'PNRRET_21_1_1A',
  PNR_Cancel: 'PNRXCL_22_1_1A',
  Ticket_CancelDocument: 'TRCANQ_14_1_1A',
  Security_SignOut: 'VLSSOQ_04_1_1A',
  // Airline Fare Families, added to the WSAP on 1 Oct 2026 (WSDL pack
  // 1ASIWJETJEC_PDT_20261001_202829) for the certification's AFF test case.
  // Amadeus's "Upsell after Shopping" flow runs the upsell and the family
  // description in one stateful session, so neither is in the stateless set.
  Fare_PriceUpsellWithoutPNR: 'TIUNRQ_23_1_1A',
  Fare_GetFareFamilyDescription: 'TFQFRQ_18_1_1A',
  MiniRule_GetFromRec: 'TMRXRQ_23_1_1A',
  Fare_PriceUpsellPNR: 'TPUPRQ_23_2_1A',
  Fare_RebookAndCreateTST: 'TARTCQ_13_1_1A',
});

export const OPERATIONS = Object.freeze(
  Object.fromEntries(
    Object.entries(SUFFIXES).map(([name, suffix]) => [
      name,
      Object.freeze({ name, suffix, action: `${ACTION_PREFIX}${suffix}`, namespace: `${BODY_NS_PREFIX}${suffix}` }),
    ]),
  ),
);

/**
 * Operations that may be sent without a Session header and retried safely.
 * Everything absent from this set mutates GDS state: a retry double-books.
 */
export const STATELESS_OPERATIONS = Object.freeze(new Set([
  'Fare_MasterPricerTravelBoardSearch',
  'Fare_MasterPricerCalendar',
  'Fare_InformativePricingWithoutPNR',
  'Fare_InformativeBestPricingWithoutPNR',
  'Fare_CheckRules',
  'Air_FlightInfo',
  'PNR_Retrieve',
]));

/** Amadeus cabin designator -> the cabin name the UI renders. */
export const CABIN_BY_DESIGNATOR = Object.freeze({
  M: 'ECONOMY',
  W: 'PREMIUM_ECONOMY',
  C: 'BUSINESS',
  F: 'FIRST',
});

/** Our travelClass input -> the designator Amadeus expects in travelFlightInfo. */
export const DESIGNATOR_BY_CABIN = Object.freeze({
  ECONOMY: 'Y',
  PREMIUM_ECONOMY: 'W',
  BUSINESS: 'C',
  FIRST: 'F',
});

/**
 * Amadeus reply conditions mapped to what the HTTP layer should say.
 *
 * `error` is customer-facing and must never carry raw Amadeus text - that goes
 * in `technicalError`, which the existing refund path already logs
 * (flight.routes.js:88). `empty: true` means "not an error at all": a search
 * that found no fares is a successful search with no results, and both clients
 * depend on that staying a 200 with `success: true`.
 */
export const ERROR_CATALOGUE = Object.freeze([
  // 931 is Amadeus's own code for "no itinerary found"; matching the code as
  // well as the text keeps this working if the wording is ever localised.
  // 977 "No available flight found for the requested segment" is the same
  // answer for a search no flight serves (BA-only on our office, Dec 2026).
  { match: /\b(931|977)\b|no.*(itinerary|fare|recommendation).*found|no available flight found|not.*available.*date/i, empty: true },
  // The passenger mix itself was refused (955 a type, 926 a count). It is the
  // request, not the service, so it must not read as "temporarily unavailable"
  // and invite a retry: every search with an infant failed this way.
  { match: /\b(955|926)\b|invalid passenger type|invalid number of passenger/i, code: 400, error: 'That group of passengers cannot be booked together. Check the number of adults, children and infants.' },
  { match: /invalid.*(city|airport|location)|unknown.*location/i, code: 400, error: 'Unknown airport or city code' },
  { match: /(authenticat|invalid.*(user|password|office)|not.*authoriz)/i, code: 502, error: 'Flight service temporarily unavailable', alert: true },
  { match: /(session|conversation).*(limit|exceed|maximum)|too many/i, code: 503, error: 'Too many concurrent requests, please retry', retryAfter: 2 },
  { match: /unable to (confirm|sell)|segment.*(closed|waitlist)|class.*not.*available/i, code: 409, error: 'That flight is no longer available at this price' },
  { match: /price.*(changed|differ)|fare.*(changed|no longer)/i, code: 409, error: 'The fare changed while booking - please search again' },
  // 911 NO FARE FOR BOOKING CODE-TRY OTHER PRICING OPTIONS: the class search
  // offered cannot be priced any more. On PDT (15 Sep 2026) Alaska, JetBlue and
  // Delta fares answered it where no class reproduced the search price. A reason
  // to search again, not an outage: checkout refuses it before the charge.
  { match: /\b911\b|no fare for booking code/i, code: 409, error: 'This fare can no longer be sold - please search again' },
  // Amadeus says "NO MATCH FOR RECORD LOCATOR" (code 1931) rather than anything
  // containing "not found", so the obvious wording alone never matches and an
  // unknown PNR came back as a 502 "temporarily unavailable" - which reads as
  // our fault and invites a retry that can never succeed.
  { match: /\b1931\b|no match for record locator|(pnr|record locator|booking).*not found/i, code: 404, error: 'Booking not found' },
  // The office is not allowed to issue tickets plated on this carrier - an
  // office/ticketing-agreement setting on Amadeus's side, not a request fault.
  // Captured on the PDT test office for an Air India booking on 2026-09-13,
  // while a Lufthansa ticket issued the same hour. It arrives after the PNR is committed, so
  // the booking stands and needs a human; alert so it is never mistaken for a
  // code regression again.
  { match: /\b2161\b|prohibited ticketing carrier/i, code: 502, error: 'Your ticket could not be issued automatically - our team will complete it', alert: true },
  // The other standing refusals issuance gave this office on PDT: "KU ETKT: NOT
  // AUTHORISED" (EN and BF the same, 15 Sep 2026), 8100 ETKT THIS CARRIER NOT
  // VALID THIS MARKET (GF), and 8102 NO INTERLINE BETWEEN CARRIERS (B6-LH, 16
  // Sep). They fell to the default - "temporarily unavailable", no alert - so a
  // carrier that starts refusing was counted as supplier flakiness. The British
  // spelling is why the credentials rule above never matched. Matched on the
  // ETKT wording, not the bare codes, so a refused void (5458 NOT AUTHORISED)
  // or an unrelated 8100 elsewhere is not caught here; a COMMUNICATIONS LINE
  // UNAVAILABLE is a link failure and stays transient.
  { match: /\bETKT\b.*(NOT AUTHORI[SZ]ED|NOT VALID THIS MARKET|NO INTERLINE BETWEEN CARRIERS)/i, code: 502, error: 'Your ticket could not be issued automatically - our team will complete it', alert: true },
]);

export const DEFAULT_ERROR = Object.freeze({ code: 502, error: 'Flight service temporarily unavailable' });

const STANDING_TICKET_REFUSAL_TEXT = /PROHIBITED TICKETING CARRIER|\bETKT\b.*(NOT AUTHORI[SZ]ED|NOT VALID THIS MARKET|NO INTERLINE BETWEEN CARRIERS|INVALID AIRLINE DESIGNATOR)/i;

/**
 * An issuance refusal that waiting or retrying cannot change: the office may
 * not ticket this carrier, in this market, or this interline. Not 9125 NEED
 * AIRLINE R/LOC (the airline is only not ready yet), not a link failure such as
 * COMMUNICATIONS LINE UNAVAILABLE, and not a void's bare NOT AUTHORISED.
 */
export const isStandingTicketRefusal = (error) => String(error?.amadeusCode ?? '') === '2161'
  || STANDING_TICKET_REFUSAL_TEXT.test(String(error?.technicalError ?? ''));
