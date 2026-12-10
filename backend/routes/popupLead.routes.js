import express from 'express';
import supabase from '../config/supabase.js';
import { popupLeadLimiter } from '../middleware/security.js';
import { normalizePopupLead, savePopupLead } from '../services/popupLeads.service.js';

const router = express.Router();

router.post('/', popupLeadLimiter, async (req, res) => {
  // Hidden field a person never fills in; a form-filling bot usually does.
  if (String(req.body?.website ?? '').trim()) return res.json({ success: true });
  const checked = normalizePopupLead(req.body);
  if (!checked.ok) return res.status(400).json({ success: false, error: checked.error });
  try {
    await savePopupLead(supabase, checked.value);
    return res.json({ success: true });
  } catch (error) {
    console.error('Pop-up lead: save failed', error?.message ?? error);
    return res.status(500).json({ success: false, error: 'Something went wrong on our side. Try again.' });
  }
});

export default router;
