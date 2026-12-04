import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Google Ads measures what its clicks lead to. The site had no Google Ads tag,
 * so the account's "Submit lead form" goal had never received data and
 * Google could not tell which ads brought customers.
 */
const load = async () => {
  vi.resetModules();
  return import('../../frontend/src/lib/googleAds.js');
};

const calls = () => window.dataLayer.map((args) => Array.from(args));

beforeEach(() => {
  delete window.dataLayer;
  delete window.gtag;
  document.head.querySelectorAll('script[data-google-ads]').forEach((s) => s.remove());
});

afterEach(() => vi.unstubAllGlobals());

describe('the Google Ads tag', () => {
  it('loads once on the live site, with the account id', async () => {
    const { loadGoogleAds, GOOGLE_ADS_ID } = await load();

    loadGoogleAds({ hostname: 'www.jetsetterss.com' });
    loadGoogleAds({ hostname: 'www.jetsetterss.com' });

    expect(GOOGLE_ADS_ID).toBe('AW-17535417438');
    const scripts = document.head.querySelectorAll('script[data-google-ads]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe('https://www.googletagmanager.com/gtag/js?id=AW-17535417438');
    expect(calls()).toContainEqual(['config', 'AW-17535417438']);
  });

  it('asks for consent first in Europe, where the law requires it', async () => {
    const { loadGoogleAds } = await load();
    loadGoogleAds({ hostname: 'jetsetterss.com' });

    const consent = calls().filter(([command, kind]) => command === 'consent' && kind === 'default');
    const europe = consent.find(([, , settings]) => Array.isArray(settings.region));
    expect(europe[2]).toMatchObject({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
    expect(europe[2].region).toEqual(expect.arrayContaining(['DE', 'FR', 'GB', 'CH', 'NO']));
    expect(consent.findIndex(([, , settings]) => Array.isArray(settings.region)))
      .toBeLessThan(calls().findIndex(([command]) => command === 'config'));
  });

  it('stays off on localhost and preview sites, so tests are not counted as customers', async () => {
    const { loadGoogleAds } = await load();
    for (const hostname of ['localhost', '127.0.0.1', 'jetset-13-abc-sahith-s-projects.vercel.app']) {
      loadGoogleAds({ hostname });
    }

    expect(document.head.querySelectorAll('script[data-google-ads]')).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });
});

describe('conversions', () => {
  it('reports a lead form as the account\'s "Submit lead form" conversion', async () => {
    const { loadGoogleAds, adsConversion } = await load();
    loadGoogleAds({ hostname: 'www.jetsetterss.com' });

    adsConversion('lead');

    expect(calls()).toContainEqual(['event', 'conversion', { send_to: 'AW-17535417438/EX31CNa-0ZwbEN74xKlB', value: 1, currency: 'USD' }]);
  });

  it('reports a booking with what was paid and its reference, so Google counts it once', async () => {
    const { loadGoogleAds, adsConversion } = await load();
    loadGoogleAds({ hostname: 'www.jetsetterss.com', labels: { purchase: 'PURCHASE-LABEL' } });

    adsConversion('purchase', { value: 356.46, transactionId: 'FLT1234' });

    expect(calls()).toContainEqual(['event', 'conversion', { send_to: 'AW-17535417438/PURCHASE-LABEL', value: 356.46, currency: 'USD', transaction_id: 'FLT1234' }]);
  });

  it('sends nothing for a conversion the account has no action for', async () => {
    const { loadGoogleAds, adsConversion } = await load();
    loadGoogleAds({ hostname: 'www.jetsetterss.com', labels: { purchase: '' } });
    const before = calls().length;

    adsConversion('purchase', { value: 100, transactionId: 'FLT1' });
    adsConversion('nonsense');

    expect(calls()).toHaveLength(before);
  });

  it('does nothing before the tag loads, or off the live site', async () => {
    const { adsConversion } = await load();

    expect(() => adsConversion('lead')).not.toThrow();
    expect(window.dataLayer).toBeUndefined();
  });
});
