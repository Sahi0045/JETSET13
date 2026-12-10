import { searchToQuery } from './searchQuery';

// Admin switch (Feature Flags > Guest flight search). No row means off.
export const GUEST_FLIGHT_SEARCH_FLAG = 'guest_flight_search';

/**
 * Who may see flight results.
 *
 * Signed-in visitors always may. A signed-out visitor may only when an admin
 * turned guest search on; while either answer is still loading the page waits,
 * and a switch that could not be read counts as off.
 *
 * @param {{ authLoading: boolean, user: object|null, guestSearch: { pending: boolean, enabled: boolean } }} state
 * @returns {'pending'|'allowed'|'login'}
 */
export function searchAccess({ authLoading, user, guestSearch }) {
  if (authLoading) return 'pending';
  if (user) return 'allowed';
  if (guestSearch?.pending) return 'pending';
  return guestSearch?.enabled === true ? 'allowed' : 'login';
}

/**
 * Where login should send the visitor back to: the same search, on the URL.
 * A search from the home page arrives as router state only, which does not
 * survive the trip through the login page.
 */
export function searchReturnUrl(searchData) {
  return searchData ? `/flights/search?${searchToQuery(searchData)}` : '/flights/search';
}
