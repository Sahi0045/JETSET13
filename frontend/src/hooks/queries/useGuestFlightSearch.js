import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../config/api-src';
import { CONFIG_READ_TIMEOUT_MS } from '../../utils/fetchTimeout';
import { GUEST_FLIGHT_SEARCH_FLAG } from '../../Pages/Common/flights/searchAccess';

export async function fetchGuestFlightSearch() {
  const res = await fetch(endpoints.featureFlags.enabled, { credentials: 'include', timeoutMs: CONFIG_READ_TIMEOUT_MS });
  if (!res.ok) throw new Error(`Feature flags unavailable (${res.status})`);
  const body = await res.json();
  return body?.data?.[GUEST_FLIGHT_SEARCH_FLAG] === true;
}

/** Whether a signed-out visitor may search flights (Feature Flags > Guest flight search). */
export function useGuestFlightSearch({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['featureFlags', 'guestFlightSearch'],
    queryFn: fetchGuestFlightSearch,
    staleTime: 1000 * 60,
    retry: 1,
    enabled,
  });
}
