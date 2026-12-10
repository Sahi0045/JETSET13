import { useQuery } from '@tanstack/react-query';
import { endpoints } from '../../config/api-src';
import { CONFIG_READ_TIMEOUT_MS } from '../../utils/fetchTimeout';

export const LEAD_POPUP_FLAG = 'lead_popup';

export async function fetchLeadPopupEnabled() {
  const res = await fetch(endpoints.featureFlags.enabled, { credentials: 'include', timeoutMs: CONFIG_READ_TIMEOUT_MS });
  if (!res.ok) throw new Error(`Feature flags unavailable (${res.status})`);
  const body = await res.json();
  return body?.data?.[LEAD_POPUP_FLAG] === true;
}

/** Whether the home page coupon pop-up is switched on (Feature Flags > Coupon pop-up). */
export function useLeadPopupEnabled({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['featureFlags', 'leadPopup'],
    queryFn: fetchLeadPopupEnabled,
    staleTime: 1000 * 60,
    retry: 0,
    enabled,
  });
}
