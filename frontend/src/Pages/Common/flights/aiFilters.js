import apiConfig from '@/config/api';

export const AI_FAILURE_COPY = "Couldn't read that, please use the filters.";
export const AI_RATE_LIMIT_COPY = 'Too many requests. Please wait a minute and try again.';

export const aiFilterContext = ({ priceRangeBounds, displayCurrency, allAirlines, airportStats, isRoundTrip, searchData, today }) => ({
  currency: displayCurrency,
  price: { min: priceRangeBounds.min, max: priceRangeBounds.max },
  airlines: [...(allAirlines || [])],
  originAirports: (airportStats?.origins || []).map((airport) => airport.code),
  destAirports: (airportStats?.dests || []).map((airport) => airport.code),
  roundTrip: Boolean(isRoundTrip),
  departDate: searchData?.departDate || null,
  today,
});

const priceWithin = (asked, current, bounds, toDisplay) => {
  const convert = (amount) => (amount == null ? null : toDisplay(amount, asked.currency));
  const min = convert(asked.min);
  const max = convert(asked.max);
  if ([min, max].some((value) => value !== null && !Number.isFinite(value))) return current;
  const low = Math.max(bounds.min, min ?? bounds.min);
  const high = Math.min(bounds.max, max ?? bounds.max);
  return low <= high ? [low, high] : current;
};

export const mergeAiFilters = (current, reply, { bounds, toDisplay }) => {
  const { price, ...rest } = reply?.filters || {};
  const next = { ...current, ...rest };
  if (price) next.price = priceWithin(price, current.price, bounds, toDisplay);
  return next;
};

export const isEmptyReply = (reply) => !reply || (
  Object.keys(reply.filters || {}).length === 0
  && !reply.sort
  && !(reply.notes || []).length
  && !reply.newSearch
);

export const readAiFilters = async (text, context) => {
  let response;
  try {
    response = await fetch(apiConfig.endpoints.chat.flightFilters, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, context }),
    });
  } catch {
    throw new Error(AI_FAILURE_COPY);
  }
  if (response.status === 429) throw new Error(AI_RATE_LIMIT_COPY);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(AI_FAILURE_COPY);
  return body;
};
