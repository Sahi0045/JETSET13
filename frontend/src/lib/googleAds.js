/**
 * Google Ads measurement: the account's Google tag, and the conversions the
 * site reports to it. The account had a "Submit lead form" goal that had never
 * received data, because the site never carried the tag.
 *
 * Only the live site loads it: a test booking on localhost or a preview build
 * would otherwise be counted as a customer the ads brought in.
 */

export const GOOGLE_ADS_ID = 'AW-17535417438';

// Conversion action labels, from each action's event snippet in Google Ads.
// An action with no label is not reported.
const CONVERSION_LABELS = {
  lead: 'EX31CNa-0ZwbEN74xKlB',
  purchase: 'QsFICMCLicUdEN74xKlB',
};

// Google requires consent before ad cookies for visitors in the EEA, the UK
// and Switzerland. The site has no consent banner, so there they stay off;
// Google then models those conversions instead of measuring them.
const CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH',
];

const LIVE_HOSTS = ['www.jetsetterss.com', 'jetsetterss.com'];

let labels = null;

export function loadGoogleAds({ hostname = window.location.hostname, labels: overrides } = {}) {
  if (labels || !LIVE_HOSTS.includes(hostname)) return;
  labels = { ...CONVERSION_LABELS, ...overrides };

  window.dataLayer = window.dataLayer || [];
  // gtag.js reads the `arguments` object itself, as Google's snippet pushes it.
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  const denied = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };
  window.gtag('consent', 'default', { ...denied, region: CONSENT_REGIONS });
  window.gtag('consent', 'default', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
  window.gtag('js', new Date());
  window.gtag('config', GOOGLE_ADS_ID);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
  script.dataset.googleAds = '';
  document.head.appendChild(script);
}

/**
 * Reports a conversion: 'lead' (a callback, quote or contact request saved) or
 * 'purchase' (a paid booking). A booking's reference goes as its transaction
 * id, so Google counts it once if the page reports it again.
 */
export function adsConversion(kind, { value, currency = 'USD', transactionId } = {}) {
  const label = labels && Object.hasOwn(labels, kind) ? labels[kind] : '';
  if (!label || typeof window.gtag !== 'function') return;
  const params = { send_to: `${GOOGLE_ADS_ID}/${label}`, value: kind === 'lead' && value == null ? 1 : value, currency };
  if (transactionId) params.transaction_id = String(transactionId);
  window.gtag('event', 'conversion', params);
}
