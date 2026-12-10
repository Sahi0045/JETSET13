const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIMITS = { title: 80, subtitle: 220, badge: 30, cta_label: 30 };

/** Today in the office's time zone (Los Angeles), `YYYY-MM-DD`. */
export const officeToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const isSafeLink = (value) => (value.startsWith('/') && !value.startsWith('//')) || /^https:\/\/[^\s]+$/i.test(value);
const isSafeImage = (value) => value.startsWith('/images/') || /^https:\/\/[^\s]+$/i.test(value);

/**
 * Check and tidy an offer from the admin form.
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function normalizePromotion(body = {}) {
  const text = (key) => String(body[key] ?? '').trim();
  const value = {
    title: text('title'),
    subtitle: text('subtitle'),
    badge: text('badge'),
    image_url: text('image_url'),
    destination_code: text('destination_code').toUpperCase() || null,
    cta_label: text('cta_label') || 'Find flights',
    cta_url: text('cta_url') || '/flights',
    starts_on: text('starts_on') || null,
    ends_on: text('ends_on') || null,
    sort_order: Number.parseInt(body.sort_order, 10) || 0,
    active: body.active !== false,
  };

  if (!value.title) return { ok: false, error: 'Add a title.' };
  for (const [key, max] of Object.entries(LIMITS)) {
    if (value[key].length > max) return { ok: false, error: `The ${key.replace('_', ' ')} can be at most ${max} characters.` };
  }
  if (!value.image_url || !isSafeImage(value.image_url)) return { ok: false, error: 'Add a photo (upload one, or paste an https:// link).' };
  if (value.destination_code && !/^[A-Z]{3}$/.test(value.destination_code)) return { ok: false, error: 'The airport code must be 3 letters, for example DXB.' };
  if (!isSafeLink(value.cta_url)) return { ok: false, error: 'The button link must start with / (a page on our site) or https://.' };
  for (const key of ['starts_on', 'ends_on']) {
    if (value[key] && !DATE.test(value[key])) return { ok: false, error: 'Dates must be in the form YYYY-MM-DD.' };
  }
  if (value.starts_on && value.ends_on && value.starts_on > value.ends_on) return { ok: false, error: 'The end date is before the start date.' };
  return { ok: true, value };
}

/** Whether an offer shows on the home page today. */
export const isLive = (promotion, today = officeToday()) =>
  promotion.active === true
  && (!promotion.starts_on || promotion.starts_on <= today)
  && (!promotion.ends_on || promotion.ends_on >= today);
