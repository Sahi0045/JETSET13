import { randomUUID } from 'node:crypto';
import supabase from '../config/supabase.js';
import { isLive, normalizePromotion, officeToday } from '../services/homePromotions.service.js';

const TABLE = 'home_promotions';
const PHOTO_BUCKET = 'cruise-photos';
const PHOTO_TYPES = ['jpg', 'jpeg', 'png', 'webp'];
const PUBLIC_FIELDS = 'id,title,subtitle,badge,image_url,destination_code,cta_label,cta_url,starts_on,ends_on,sort_order,active';

const failed = (res, what, error) => {
  console.error(`Holiday offers: ${what} failed`, error?.message ?? error);
  return res.status(500).json({ success: false, error: 'Something went wrong on our side. Try again.' });
};

export const listLivePromotions = async (req, res) => {
  const { data, error } = await supabase.from(TABLE).select(PUBLIC_FIELDS).eq('active', true)
    .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) return failed(res, 'list', error);
  const today = officeToday();
  res.setHeader('Cache-Control', 'public, max-age=60');
  return res.json({ success: true, data: (data || []).filter((row) => isLive(row, today)) });
};

export const listAllPromotions = async (req, res) => {
  const { data, error } = await supabase.from(TABLE).select('*')
    .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) return failed(res, 'admin list', error);
  return res.json({ success: true, data: data || [], today: officeToday() });
};

export const createPromotion = async (req, res) => {
  const checked = normalizePromotion(req.body);
  if (!checked.ok) return res.status(400).json({ success: false, error: checked.error });
  const { data, error } = await supabase.from(TABLE).insert(checked.value).select().single();
  if (error) return failed(res, 'create', error);
  return res.status(201).json({ success: true, data });
};

export const updatePromotion = async (req, res) => {
  const checked = normalizePromotion(req.body);
  if (!checked.ok) return res.status(400).json({ success: false, error: checked.error });
  const { data, error } = await supabase.from(TABLE).update({ ...checked.value, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).select().maybeSingle();
  if (error) return failed(res, 'update', error);
  if (!data) return res.status(404).json({ success: false, error: 'That offer no longer exists.' });
  return res.json({ success: true, data });
};

export const deletePromotion = async (req, res) => {
  const { error } = await supabase.from(TABLE).delete().eq('id', req.params.id);
  if (error) return failed(res, 'delete', error);
  return res.json({ success: true });
};

export const promotionPhotoUploadUrl = async (req, res) => {
  const ext = String(req.body?.filename ?? '').split('.').pop().toLowerCase();
  if (!PHOTO_TYPES.includes(ext)) return res.status(400).json({ success: false, error: 'Upload a JPG, PNG or WebP photo.' });
  const path = `promotions/${randomUUID()}.${ext}`;
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const { data, error } = await bucket.createSignedUploadUrl(path);
  if (error) return failed(res, 'photo upload', error);
  return res.json({ success: true, data: { bucket: PHOTO_BUCKET, path: data.path ?? path, token: data.token, publicUrl: bucket.getPublicUrl(path).data.publicUrl } });
};
