import { describe, expect, it } from 'vitest';
import { isLive, normalizePromotion, officeToday } from '../../backend/services/homePromotions.service.js';

const valid = { title: 'Christmas in New York', image_url: '/images/destinations/x.webp' };

describe('holiday offer validation', () => {
  it('accepts a minimal offer and fills the defaults', () => {
    const result = normalizePromotion(valid);
    expect(result.ok).toBe(true);
    expect(result.value).toMatchObject({ cta_label: 'Find flights', cta_url: '/flights', destination_code: null, active: true, sort_order: 0 });
  });

  it('needs a title and a safe photo', () => {
    expect(normalizePromotion({ ...valid, title: ' ' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, image_url: 'javascript:alert(1)' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, image_url: 'http://insecure.example/x.jpg' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, image_url: 'https://cdn.example/x.jpg' }).ok).toBe(true);
  });

  it('only links to our pages or https', () => {
    expect(normalizePromotion({ ...valid, cta_url: '//evil.example' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, cta_url: 'javascript:alert(1)' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, cta_url: '/request' }).ok).toBe(true);
  });

  it('checks the airport code and the dates', () => {
    expect(normalizePromotion({ ...valid, destination_code: 'dxb' }).value.destination_code).toBe('DXB');
    expect(normalizePromotion({ ...valid, destination_code: 'DUBAI' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, starts_on: '2026-12-20', ends_on: '2026-12-01' }).ok).toBe(false);
    expect(normalizePromotion({ ...valid, starts_on: '20/12/2026' }).ok).toBe(false);
  });
});

describe('which offers show today', () => {
  const today = '2026-12-10';
  it('shows an offer that is on and inside its dates, including the last day', () => {
    expect(isLive({ active: true, starts_on: '2026-12-01', ends_on: '2026-12-10' }, today)).toBe(true);
    expect(isLive({ active: true, starts_on: null, ends_on: null }, today)).toBe(true);
  });
  it('hides an offer that is off, not started or over', () => {
    expect(isLive({ active: false, starts_on: null, ends_on: null }, today)).toBe(false);
    expect(isLive({ active: true, starts_on: '2026-12-11', ends_on: null }, today)).toBe(false);
    expect(isLive({ active: true, starts_on: null, ends_on: '2026-12-09' }, today)).toBe(false);
  });
  it('counts the day in Los Angeles, the office time zone', () => {
    expect(officeToday(new Date('2026-12-11T05:00:00Z'))).toBe('2026-12-10');
  });
});
