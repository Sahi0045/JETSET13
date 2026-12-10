/**
 * Whether a signed-out visitor may see flight fares: the admin panel's switch
 * (Feature Flags > Guest flight search). The website reads the same row through
 * GET /api/feature-flags/enabled; the chatbot asks here before it searches.
 *
 * No row, a read error, anything but a stored `true` means off, so a database
 * hiccup can only ever ask a visitor to log in.
 */

export const GUEST_FLIGHT_SEARCH_FLAG = 'guest_flight_search';

/** @returns {Promise<boolean>} true only when the stored switch is on */
export async function isGuestFlightSearchEnabled(client) {
  try {
    const { data, error } = await client
      .from('feature_flags')
      .select('enabled')
      .eq('flag_name', GUEST_FLIGHT_SEARCH_FLAG)
      .maybeSingle();
    if (error) return false;
    return data?.enabled === true;
  } catch {
    return false;
  }
}

/** The results page for a chat search, where a signed-out visitor meets the login card. */
export function chatSearchUrl(search = {}) {
  const q = new URLSearchParams({ from: String(search.from || ''), to: String(search.to || ''), date: String(search.departDate || '') });
  if (search.returnDate) q.set('returnDate', search.returnDate);
  const adults = Number(search.adults) || 1;
  if (adults !== 1) q.set('adults', String(adults));
  if (Number(search.children)) q.set('children', String(Number(search.children)));
  if (Number(search.infants)) q.set('infants', String(Number(search.infants)));
  if (search.travelClass && search.travelClass !== 'ECONOMY') q.set('travelClass', search.travelClass);
  return `/flights/search?${q.toString()}`;
}
