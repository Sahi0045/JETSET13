import { describe, expect, it, vi } from 'vitest';
import { normalizePopupLead, savePopupLead, POPUP_CONSENT_TEXT } from '../../backend/services/popupLeads.service.js';

const valid = { name: '  Jane   Doe ', email: ' Jane.Doe@Gmail.com ', callingCode: '+1', phone: '(415) 555-0132', sourcePage: '/' };

describe('pop-up entry check', () => {
  it('tidies a valid entry', () => {
    expect(normalizePopupLead(valid)).toEqual({ ok: true, value: { name: 'Jane Doe', email: 'jane.doe@gmail.com', phone: '+1 4155550132', source_page: '/' } });
  });

  it('refuses a missing name, a bad email or a bad number', () => {
    expect(normalizePopupLead({ ...valid, name: ' ' }).ok).toBe(false);
    expect(normalizePopupLead({ ...valid, name: '<script>' }).ok).toBe(false);
    expect(normalizePopupLead({ ...valid, email: 'jane@' }).ok).toBe(false);
    expect(normalizePopupLead({ ...valid, phone: '123' }).ok).toBe(false);
    expect(normalizePopupLead({ ...valid, callingCode: '' }).ok).toBe(false);
    expect(normalizePopupLead({ ...valid, phone: '1234567890123456' }).ok).toBe(false);
  });

  it('drops a leading 0 and keeps only a page path as the source', () => {
    expect(normalizePopupLead({ ...valid, callingCode: '91', phone: '088240 13820' }).value.phone).toBe('+91 8824013820');
    expect(normalizePopupLead({ ...valid, sourcePage: 'https://evil.example' }).value.source_page).toBeNull();
  });
});

function fakeClient(existing = null, insertError = null) {
  const calls = { insert: null, update: null };
  const table = {
    select: () => table,
    eq: () => table,
    maybeSingle: async () => ({ data: existing, error: null }),
    insert: async (row) => { calls.insert = row; return { error: insertError }; },
    update: (row) => { calls.update = row; return { eq: async () => ({ error: null }) }; },
  };
  return { client: { from: vi.fn(() => table) }, calls };
}

describe('saving an entry', () => {
  const lead = { name: 'Jane Doe', email: 'jane@gmail.com', phone: '+1 4155550132', source_page: '/' };

  it('stores a new entry with the consent text shown on the form', async () => {
    const { client, calls } = fakeClient();
    expect(await savePopupLead(client, lead)).toEqual({ isNew: true });
    expect(calls.insert).toEqual({ ...lead, consent_text: POPUP_CONSENT_TEXT });
  });

  it('updates the number and counts the entry for an email already on the list', async () => {
    const { client, calls } = fakeClient({ id: 'x', entries: 2 });
    expect(await savePopupLead(client, lead)).toEqual({ isNew: false });
    expect(calls.update).toMatchObject({ name: 'Jane Doe', phone: lead.phone, entries: 3 });
    expect(calls.insert).toBeNull();
  });

  it('treats a race on the same email as already saved', async () => {
    const { client } = fakeClient(null, { code: '23505' });
    expect(await savePopupLead(client, lead)).toEqual({ isNew: false });
  });
});
