export const SORT_ORDERS = ['price', '-price', 'recommended', 'nonstop_first', 'duration', 'departure', 'arrival'];

const LAST_MINUTE = 1439;
const MAX_NOTES = 5;
const OVERNIGHT_NOTE = "Overnight time ranges can't be set here; please use the time filter.";

const normalise = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const asList = (value) => (Array.isArray(value) ? value : []);

const matchName = (asked, names) => {
  const key = normalise(asked);
  if (!key) return null;
  const exact = names.find((name) => normalise(name) === key);
  if (exact) return exact;
  const starts = names.filter((name) => normalise(name).startsWith(key));
  return starts.length === 1 ? starts[0] : null;
};

const minuteOf = (value) => {
  const match = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
};

const timeRange = (fromValue, toValue, notes) => {
  const from = minuteOf(fromValue);
  const to = minuteOf(toValue);
  if (from === null && to === null) return null;
  const range = [from ?? 0, to ?? LAST_MINUTE];
  if (range[0] > range[1]) {
    notes.push(OVERNIGHT_NOTE);
    return null;
  }
  return range;
};

const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

const nonNegative = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

const isRealDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
  const date = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
};

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const shiftDays = (iso, days) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const weekdayNear = (name, departDate, today) => {
  const target = WEEKDAYS.indexOf(String(name ?? '').trim().toLowerCase());
  if (target < 0 || !isRealDate(departDate)) return null;
  const searched = new Date(`${departDate}T12:00:00Z`).getUTCDay();
  const offset = ((target - searched + 10) % 7) - 3;
  const date = shiftDays(departDate, offset);
  return today && date < today ? shiftDays(date, 7) : date;
};

const airportsWithin = (asked, available, direction, notes) => {
  const codes = asList(available).map((code) => String(code).toUpperCase());
  const kept = [];
  asList(asked).forEach((value) => {
    const code = String(value ?? '').trim().toUpperCase();
    if (!code) return;
    if (codes.includes(code)) {
      if (!kept.includes(code)) kept.push(code);
    } else {
      notes.push(`No flights ${direction} ${code} in these results.`);
    }
  });
  return kept;
};

export const sanitizeFilterReply = (raw, context) => {
  const answer = raw && typeof raw === 'object' ? raw : {};
  const ctx = context || {};
  const filters = {};
  const notes = [];

  const priceMin = positive(answer.priceMin);
  const priceMax = nonNegative(answer.priceMax);
  if (priceMin !== null || priceMax !== null) {
    const named = String(answer.priceCurrency ?? '').trim().toUpperCase();
    filters.price = {
      min: priceMin,
      max: priceMax,
      currency: /^[A-Z]{3}$/.test(named) ? named : ctx.currency,
    };
  }

  const stops = [...new Set(asList(answer.stops).filter((value) => [0, 1, 2].includes(value)))].sort((a, b) => a - b);
  if (stops.length > 0 && stops.length < 3) filters.stops = stops;

  const airlineNames = asList(ctx.airlines);
  const airlines = [];
  asList(answer.airlines).forEach((asked) => {
    const name = matchName(asked, airlineNames);
    if (name) {
      if (!airlines.includes(name)) airlines.push(name);
    } else if (String(asked ?? '').trim()) {
      notes.push(`No ${String(asked).trim()} flights in these results.`);
    }
  });
  if (airlines.length > 0) filters.airlines = airlines;

  const outbound = timeRange(answer.outboundFrom, answer.outboundTo, notes);
  if (outbound) filters.outboundTimes = outbound;
  if (ctx.roundTrip) {
    const inbound = timeRange(answer.returnFrom, answer.returnTo, notes);
    if (inbound) filters.returnTimes = inbound;
  }

  const journey = positive(answer.maxJourneyHours);
  if (journey !== null) filters.maxJourney = Math.round(journey * 60);
  const layover = positive(answer.maxLayoverHours);
  if (layover !== null) filters.maxLayover = Math.round(layover * 60);

  if (['included', 'cabin_only'].includes(answer.baggage)) filters.baggage = answer.baggage;
  if (['yes', 'no'].includes(answer.refundable)) filters.refundable = answer.refundable;

  const origins = airportsWithin(answer.originAirports, ctx.originAirports, 'from', notes);
  if (origins.length > 0) filters.originAirports = origins;
  const dests = airportsWithin(answer.destAirports, ctx.destAirports, 'to', notes);
  if (dests.length > 0) filters.destAirports = dests;

  const sort = SORT_ORDERS.includes(answer.sort) ? answer.sort : null;

  const namedDate = String(answer.newDate ?? '');
  const newDate = isRealDate(namedDate) ? namedDate : weekdayNear(answer.newWeekday, ctx.departDate, ctx.today) ?? '';
  const newSearch = isRealDate(newDate)
    && newDate !== ctx.departDate
    && (!ctx.today || newDate >= ctx.today)
    ? { departDate: newDate }
    : null;

  const city = String(answer.otherCity ?? '').trim();
  if (city) notes.push(`To search ${city}, change the search above.`);

  return {
    filters,
    sort,
    notes: [...new Set(notes)].slice(0, MAX_NOTES),
    newSearch,
  };
};
