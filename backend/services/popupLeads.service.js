export const POPUP_CONSENT_TEXT = 'Coupons are sent to selected entries. By continuing you agree to get offers from Jetsetters by email and SMS. Unsubscribe any time.';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,}$/i;

/**
 * Check and tidy a pop-up entry.
 * @returns {{ ok: true, value: { name: string, email: string, phone: string, source_page: string|null } } | { ok: false, error: string }}
 */
export function normalizePopupLead(body = {}) {
  const name = String(body.name ?? '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 80 || /[<>@\d]/.test(name)) return { ok: false, error: 'Enter your name.' };

  const email = String(body.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: 'Enter a valid email address.' };

  const code = String(body.callingCode ?? '').replace(/\D/g, '').replace(/^00/, '');
  const number = String(body.phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (!code || code.length > 4) return { ok: false, error: 'Choose your country code.' };
  if (number.length < 6 || code.length + number.length > 15) return { ok: false, error: 'Enter a valid mobile number.' };

  const page = String(body.sourcePage ?? '').trim();
  const sourcePage = page.startsWith('/') ? page.slice(0, 200) : null;
  return { ok: true, value: { name, email, phone: `+${code} ${number}`, source_page: sourcePage } };
}

/** Save an entry; the same email again updates its name and number and counts the entry. */
export async function savePopupLead(client, lead) {
  const { data: existing, error: readError } = await client.from('popup_leads')
    .select('id, entries').eq('email', lead.email).maybeSingle();
  if (readError) throw readError;
  if (existing) {
    const { error } = await client.from('popup_leads')
      .update({ name: lead.name, phone: lead.phone, source_page: lead.source_page, entries: (existing.entries || 1) + 1, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
    if (error) throw error;
    return { isNew: false };
  }
  const { error } = await client.from('popup_leads').insert({ ...lead, consent_text: POPUP_CONSENT_TEXT });
  if (error) {
    if (error.code === '23505') return { isNew: false };
    throw error;
  }
  return { isNew: true };
}
