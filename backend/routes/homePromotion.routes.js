import express from 'express';
import { admin, protect } from '../middleware/auth.middleware.js';
import {
  createPromotion, deletePromotion, listAllPromotions, listLivePromotions, promotionPhotoUploadUrl, updatePromotion,
} from '../controllers/homePromotion.controller.js';

const router = express.Router();

// Express 4 never answers a request whose async handler throws.
const safe = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch((error) => {
  console.error('Holiday offers: unexpected error', error?.message ?? error);
  if (!res.headersSent) res.status(500).json({ success: false, error: 'Something went wrong on our side. Try again.' });
});

router.get('/', safe(listLivePromotions));
router.get('/admin', protect, admin, safe(listAllPromotions));
router.post('/admin', protect, admin, safe(createPromotion));
router.put('/admin/:id', protect, admin, safe(updatePromotion));
router.delete('/admin/:id', protect, admin, safe(deletePromotion));
router.post('/admin/photo-upload-url', protect, admin, safe(promotionPhotoUploadUrl));

export default router;
