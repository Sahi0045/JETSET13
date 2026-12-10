import React, { useCallback, useEffect, useState } from 'react';
import supabase from '../../lib/supabase';
import { adminFetch, readAdminResponse } from '../../utils/adminAuth';
import { getApiUrl } from '../../utils/apiHelper';
import { useRegisterRefresh } from './shell/RefreshContext';

const FIELD = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-[#055B75] focus:outline-none focus:ring-1 focus:ring-[#055B75]';
const PRIMARY = 'rounded-lg bg-[#055B75] px-4 py-2 font-semibold text-white hover:bg-[#034457] disabled:opacity-60';
const SECONDARY = 'rounded-lg border border-[#055B75]/30 px-4 py-2 font-semibold text-[#055B75] hover:bg-[#F1FBFD] disabled:opacity-60';

const EMPTY = {
  title: '', subtitle: '', badge: '', image_url: '', destination_code: '', cta_label: 'Find flights', cta_url: '/flights',
  starts_on: '', ends_on: '', sort_order: 0, active: true,
};

async function call(path, options) {
  let response;
  try {
    response = await adminFetch(getApiUrl(`home-promotions/admin${path}`), options);
  } catch {
    return { error: 'The server could not be reached. Try again.' };
  }
  try {
    const body = await readAdminResponse(response);
    if (body?.success !== true) return { error: body?.error || 'The server sent an answer that could not be read.' };
    return { body };
  } catch (error) {
    if (error?.sessionExpired) window.location.replace('/admin/login?expired=1');
    return { error: error?.message || 'The server sent an answer that could not be read.' };
  }
}

export const offerStatus = (offer, today) => {
  if (!offer.active) return { label: 'Off', tone: 'bg-gray-100 text-gray-600' };
  if (offer.ends_on && offer.ends_on < today) return { label: 'Ended', tone: 'bg-gray-100 text-gray-600' };
  if (offer.starts_on && offer.starts_on > today) return { label: 'Scheduled', tone: 'bg-amber-50 text-amber-700' };
  return { label: 'Live', tone: 'bg-emerald-50 text-emerald-700' };
};

export default function HolidayOffers() {
  const [offers, setOffers] = useState([]);
  const [today, setToday] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await call('', { method: 'GET' });
    setLoading(false);
    if (result.error) { setError(result.error); return; }
    setError(null);
    setOffers(result.body.data);
    setToday(result.body.today);
  }, []);

  useEffect(() => { load(); }, [load]);
  useRegisterRefresh(load, [load]);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const uploadPhoto = async (file) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    const result = await call('/photo-upload-url', { method: 'POST', body: JSON.stringify({ filename: file.name }) });
    if (result.error) { setError(result.error); setUploading(false); return; }
    const { bucket, path, token, publicUrl } = result.body.data;
    const { error: uploadError } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, file);
    setUploading(false);
    if (uploadError) { setError('The photo could not be uploaded. Try again.'); return; }
    set({ image_url: publicUrl });
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const { id, created_at: _created, updated_at: _updated, ...fields } = form;
    const result = await call(id ? `/${id}` : '', { method: id ? 'PUT' : 'POST', body: JSON.stringify(fields) });
    setSaving(false);
    if (result.error) { setError(result.error); return; }
    setNotice(id ? 'Offer saved.' : 'Offer added.');
    setTimeout(() => setNotice(null), 4000);
    setForm(null);
    load();
  };

  const toggle = async (offer) => {
    const { id, created_at: _created, updated_at: _updated, ...fields } = offer;
    const result = await call(`/${id}`, { method: 'PUT', body: JSON.stringify({ ...fields, active: !offer.active }) });
    if (result.error) { setError(result.error); return; }
    load();
  };

  const remove = async (offer) => {
    if (!window.confirm(`Delete "${offer.title}"? This cannot be undone.`)) return;
    const result = await call(`/${offer.id}`, { method: 'DELETE' });
    if (result.error) { setError(result.error); return; }
    setNotice('Offer deleted.');
    setTimeout(() => setNotice(null), 4000);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-gray-600">Holiday ads on the home page. An offer shows only while it is on and between its start and end dates.</p>
        {!form && <button type="button" className={PRIMARY} onClick={() => setForm({ ...EMPTY })}>Add an offer</button>}
      </div>

      {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-red-700">{error}</div>}
      {notice && <div className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-700">{notice}</div>}

      {form && (
        <form onSubmit={save} className="grid gap-4 rounded-2xl border border-gray-200 bg-white p-6 md:grid-cols-2">
          <h2 className="md:col-span-2 text-lg font-semibold text-[#034457]">{form.id ? 'Edit offer' : 'New offer'}</h2>
          <label className="text-sm md:col-span-2">Title
            <input className={FIELD} value={form.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} placeholder="Christmas in New York" required />
          </label>
          <label className="text-sm md:col-span-2">Text
            <textarea className={FIELD} rows={2} value={form.subtitle} maxLength={220} onChange={(e) => set({ subtitle: e.target.value })} placeholder="One or two short sentences. No prices or discounts we cannot honour." />
          </label>
          <label className="text-sm">Badge (small label on the photo)
            <input className={FIELD} value={form.badge} maxLength={30} onChange={(e) => set({ badge: e.target.value })} placeholder="Christmas" />
          </label>
          <label className="text-sm">Order (lowest shows first)
            <input className={FIELD} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} />
          </label>
          <div className="text-sm md:col-span-2">
            Photo
            <div className="mt-1 flex flex-wrap items-center gap-4">
              {form.image_url && <img src={form.image_url} alt="" className="h-20 w-32 rounded-lg object-cover" />}
              <label className={`${SECONDARY} cursor-pointer`}>
                {uploading ? 'Uploading…' : 'Upload a photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading} onChange={(e) => { uploadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <input className={`${FIELD} mt-0 flex-1 min-w-[220px]`} value={form.image_url} onChange={(e) => set({ image_url: e.target.value })} placeholder="or paste an https:// photo link" />
            </div>
          </div>
          <label className="text-sm">Airport code (optional)
            <input className={FIELD} value={form.destination_code || ''} maxLength={3} onChange={(e) => set({ destination_code: e.target.value.toUpperCase() })} placeholder="DXB" />
            <span className="mt-1 block text-xs text-gray-500">With a code, the button searches flights to that airport.</span>
          </label>
          <label className="text-sm">Button text
            <input className={FIELD} value={form.cta_label} maxLength={30} onChange={(e) => set({ cta_label: e.target.value })} />
          </label>
          <label className="text-sm md:col-span-2">Button link (used when there is no airport code)
            <input className={FIELD} value={form.cta_url} onChange={(e) => set({ cta_url: e.target.value })} placeholder="/flights or https://…" />
          </label>
          <label className="text-sm">Show from
            <input className={FIELD} type="date" value={form.starts_on || ''} onChange={(e) => set({ starts_on: e.target.value })} />
          </label>
          <label className="text-sm">Show until (last day)
            <input className={FIELD} type="date" value={form.ends_on || ''} onChange={(e) => set({ ends_on: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} /> Show on the home page
          </label>
          <div className="flex gap-3 md:col-span-2">
            <button type="submit" className={PRIMARY} disabled={saving || uploading}>{saving ? 'Saving…' : 'Save offer'}</button>
            <button type="button" className={SECONDARY} onClick={() => { setForm(null); setError(null); }}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-gray-500">Loading offers…</p>
      ) : offers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-gray-500">No offers yet. Add one to show a holiday ad on the home page.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {offers.map((offer) => {
            const status = offerStatus(offer, today);
            return (
              <li key={offer.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                <img src={offer.image_url} alt="" className="h-36 w-full object-cover" />
                <div className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>{status.label}</span>
                    {offer.badge && <span className="text-xs font-semibold uppercase tracking-wide text-[#055B75]">{offer.badge}</span>}
                  </div>
                  <h3 className="font-semibold text-[#034457]">{offer.title}</h3>
                  <p className="text-sm text-gray-600">{offer.starts_on || 'Any time'} → {offer.ends_on || 'no end'}{offer.destination_code ? ` · flights to ${offer.destination_code}` : ''}</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button type="button" className={SECONDARY} onClick={() => setForm({ ...EMPTY, ...offer, destination_code: offer.destination_code || '' })}>Edit</button>
                    <button type="button" className={SECONDARY} onClick={() => toggle(offer)}>{offer.active ? 'Turn off' : 'Turn on'}</button>
                    <button type="button" className="rounded-lg px-4 py-2 font-semibold text-red-700 hover:bg-red-50" onClick={() => remove(offer)}>Delete</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
