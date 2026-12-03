import express from 'express';
import axios from 'axios';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { protect, optionalProtect, admin } from '../middleware/auth.middleware.js';
import { getUserMembership } from '../config/membershipTiers.js';
import { membershipEndAfter, paidOnArcOrder, planFor } from '../services/membership.service.js';

dotenv.config();

const router = express.Router();

const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY;

const supabase =
    supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

function requireSupabase(req, res, next) {
    if (!supabase) {
        return res.status(503).json({
            success: false,
            message: 'Subscription service unavailable: configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
        });
    }
    next();
}

router.use(requireSupabase);

const ARC_PAY_CONFIG = {
    MERCHANT_ID: process.env.ARC_PAY_MERCHANT_ID,
    API_PASSWORD: process.env.ARC_PAY_API_PASSWORD,
    BASE_URL: process.env.ARC_PAY_BASE_URL || 'https://api.arcpay.travel/api/rest/version/77',
};

const arcAuthHeader = () =>
    'Basic ' + Buffer.from(`merchant.${ARC_PAY_CONFIG.MERCHANT_ID}:${ARC_PAY_CONFIG.API_PASSWORD}`).toString('base64');

const arcConfigured = () => Boolean(ARC_PAY_CONFIG.MERCHANT_ID && ARC_PAY_CONFIG.API_PASSWORD);

const statusOf = (membership) => ({
    subscription_tier: membership.active ? membership.tier : null,
    subscription_end_date: membership.endDate,
    active: membership.active,
});

/**
 * Starts a pass once ARC confirms it was paid in full. The pending row is
 * claimed in one conditional update, so the same payment confirmed twice (the
 * return page and the webhook, or a refresh) extends the membership once.
 * Returns 'activated', 'already-active', 'not-pending', 'underpaid' or
 * 'unverified'.
 */
async function activatePaidPass(sub) {
    const plan = planFor(sub.plan_type);
    if (!plan) return 'not-pending';
    if (sub.status === 'active') return 'already-active';
    if (sub.status !== 'pending') return 'not-pending';
    if (!arcConfigured()) return 'unverified';

    let order;
    try {
        const response = await axios.get(
            `${ARC_PAY_CONFIG.BASE_URL}/merchant/${ARC_PAY_CONFIG.MERCHANT_ID}/order/${encodeURIComponent(sub.transaction_id)}`,
            { headers: { Authorization: arcAuthHeader(), Accept: 'application/json' }, timeout: 30000 }
        );
        order = response.data;
    } catch (error) {
        console.error('Membership: ARC order read failed', error.response?.data || error.message);
        return 'unverified';
    }
    // The page used to send the price, and a paid order of any amount started
    // the pass: a 12-month pass could be bought for one cent.
    if (Math.abs(paidOnArcOrder(order) - plan.price) > 0.005) return 'underpaid';

    const current = await getUserMembership(supabase, sub.user_id);
    const now = new Date();
    const endDate = membershipEndAfter({ now, currentEnd: current.active ? current.endDate : null, months: plan.months });

    const { data: claimed, error: claimError } = await supabase
        .from('user_subscriptions')
        .update({ status: 'active', start_date: now.toISOString(), end_date: endDate })
        .eq('transaction_id', sub.transaction_id)
        .eq('status', 'pending')
        .select('id');
    if (claimError) throw claimError;
    if (!claimed || claimed.length === 0) return 'already-active';

    // A copy for older readers of the users row; the passes are the record.
    const { error: mirrorError } = await supabase
        .from('users')
        .update({ subscription_tier: sub.plan_type, subscription_end_date: endDate })
        .eq('id', sub.user_id);
    if (mirrorError) console.error('Membership: users copy not updated', mirrorError.message);
    return 'activated';
}

const PASS_ANSWERS = {
    activated: [200, { success: true, alreadyActive: false }],
    'already-active': [200, { success: true, alreadyActive: true }],
    'not-pending': [200, { success: false, message: 'This membership payment is no longer pending. Please contact support if this is unexpected.' }],
    underpaid: [200, { success: false, message: 'Payment not completed or still processing.' }],
    unverified: [502, { success: false, message: 'Could not verify payment with ARC. Try again shortly or contact support.' }],
};

// POST /api/subscription/checkout - the signed-in user buys a pass
router.post('/checkout', protect, async (req, res) => {
    try {
        const plan = planFor(req.body?.planId);
        if (!plan) {
            return res.status(400).json({ success: false, message: 'Unknown membership plan.' });
        }
        const userId = req.user?.id;
        const email = req.user?.email;
        if (!userId || !email) {
            return res.status(401).json({ success: false, message: 'Please log in to buy a membership.' });
        }
        if (!arcConfigured()) {
            throw new Error('ARC Pay credentials not properly loaded');
        }

        const transactionRef = `SUB-${Date.now()}-${uuidv4().substring(0, 8)}`;
        // Return to the ORIGIN the checkout was started from, so a payment initiated on
        // localhost comes back to localhost (and completes against the same backend/ARC
        // session) instead of bouncing to the prod site.
        const frontend =
            req.get('origin') ||
            req.body?.returnOrigin ||
            process.env.FRONTEND_URL ||
            'http://localhost:5173';

        // Mirror the proven hosted-checkout payload (apiOperation INITIATE_CHECKOUT).
        const orderData = {
            apiOperation: 'INITIATE_CHECKOUT',
            interaction: {
                operation: 'PURCHASE',
                returnUrl: `${frontend}/membership?status=success&tx=${transactionRef}`,
                cancelUrl: `${frontend}/membership?status=cancel`,
                merchant: { name: 'Jetsetter Travel' },
                displayControl: { billingAddress: 'MANDATORY', customerEmail: 'MANDATORY' },
                timeout: 900
            },
            order: {
                id: transactionRef,
                reference: transactionRef,
                amount: plan.price.toFixed(2),
                currency: 'USD',
                description: `Jetsetters membership, ${plan.label}`
            },
            customer: { email }
        };

        const response = await axios.post(
            `${ARC_PAY_CONFIG.BASE_URL}/merchant/${ARC_PAY_CONFIG.MERCHANT_ID}/session`,
            orderData,
            {
                headers: {
                    'Authorization': arcAuthHeader(),
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                timeout: 30000,
            }
        );

        const sessionId = response.data?.session?.id || response.data?.sessionId || response.data?.id;
        if (!sessionId) {
            console.error('Unexpected ARC Pay response:', response.data);
            throw new Error('Failed to create payment session format');
        }

        // Clean up this user's prior UNPAID pending intents so retries/abandoned
        // checkouts don't pile up duplicate rows. Only 'pending' is removed.
        await supabase
            .from('user_subscriptions')
            .delete()
            .eq('user_id', userId)
            .eq('status', 'pending');

        // Nothing is sent to the payment page unless this row is saved: it is
        // how the payment is matched to the member afterwards. Its failure used
        // to be ignored, and the member paid for a pass that could not start.
        const { error: insertError } = await supabase.from('user_subscriptions').insert([{
            user_id: userId,
            plan_type: plan.id,
            status: 'pending',
            end_date: new Date().toISOString(),
            transaction_id: transactionRef
        }]);
        if (insertError) {
            console.error('Membership: pending pass not saved', insertError.message);
            return res.status(500).json({ success: false, message: 'Failed to initiate checkout' });
        }

        res.json({
            success: true,
            checkoutUrl: `https://api.arcpay.travel/checkout/pay/${sessionId}`,
            sessionId,
            orderId: transactionRef
        });
    } catch (error) {
        console.error('Subscription Checkout Error:', error.response?.data || error.message);
        res.status(500).json({
            success: false,
            message: 'Failed to initiate checkout',
        });
    }
});

// POST /api/subscription/complete — after ARC returnUrl (?status=success&tx=ORDER_ID)
router.post('/complete', optionalProtect, async (req, res) => {
    try {
        const { transactionId } = req.body || {};
        if (!transactionId || typeof transactionId !== 'string') {
            return res.status(400).json({ success: false, message: 'transactionId is required' });
        }

        const { data: sub, error: findErr } = await supabase
            .from('user_subscriptions')
            .select('*')
            .eq('transaction_id', transactionId.trim())
            .maybeSingle();

        if (findErr) throw findErr;
        if (!sub) {
            return res.status(404).json({ success: false, message: 'Subscription not found for this payment.' });
        }
        if (req.user?.id && sub.user_id !== req.user.id) {
            return res.status(403).json({ success: false, message: 'Not allowed.' });
        }

        const [status, body] = PASS_ANSWERS[await activatePaidPass(sub)];
        return res.status(status).json(body);
    } catch (error) {
        console.error('Subscription complete error:', error);
        return res.status(500).json({ success: false, message: 'Failed to complete subscription.' });
    }
});

const sendStatus = async (req, res) => {
    try {
        if (req.params.userId && req.params.userId !== req.user?.id) {
            return res.status(403).json({ success: false, message: 'Not allowed.' });
        }
        const membership = await getUserMembership(supabase, req.user.id);
        res.json({ success: true, data: statusOf(membership) });
    } catch (error) {
        console.error('Status fetch error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch status' });
    }
};

// GET /api/subscription/status - the signed-in user's own membership
router.get('/status', protect, sendStatus);
// GET /api/subscription/status/:userId - kept for the apps; only your own
router.get('/status/:userId', protect, sendStatus);

// POST /api/subscription/webhook
router.post('/webhook', async (req, res) => {
    try {
        const { orderId } = req.body || {};
        if (!orderId) {
            return res.status(400).json({ success: false, message: 'orderId is required' });
        }

        const { data: sub, error } = await supabase
            .from('user_subscriptions')
            .select('*')
            .eq('transaction_id', String(orderId).trim())
            .maybeSingle();

        if (error) throw error;
        if (!sub) {
            return res.status(404).json({ success: false, message: 'Unknown order' });
        }
        // This endpoint is unauthenticated and unsigned, so nothing it is sent
        // is trusted: the payment is read from ARC, as /complete reads it.
        const [status, body] = PASS_ANSWERS[await activatePaidPass(sub)];
        return res.status(status).json(body);
    } catch (error) {
        console.error('Webhook error:', error);
        res.status(500).json({ success: false, message: 'Webhook processing failed' });
    }
});

// GET /api/subscription (Admin: list all subscriptions)
router.get('/', protect, admin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('user_subscriptions')
            .select(`
                *,
                users!inner(first_name, last_name, email)
            `)
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Map data to easier format
        const formattedData = data.map(sub => ({
            ...sub,
            user_email: sub.users?.email,
            user_name: `${sub.users?.first_name || ''} ${sub.users?.last_name || ''}`.trim() || 'Unknown User'
        }));

        res.json({ success: true, data: formattedData });
    } catch (error) {
        console.error('Admin Fetch subscriptions error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch subscriptions' });
    }
});

// PUT /api/subscription/:id (Admin: update subscription status)
router.put('/:id', protect, admin, async (req, res) => {
    try {
        const { id } = req.params;
        const { status, plan_type, end_date } = req.body;

        // Build the update from provided fields only — never write an empty string into the
        // NOT NULL timestamptz end_date (that errors and leaves the row unchanged → the
        // dreaded "I changed it but nothing happened").
        const subUpdate = {};
        if (status !== undefined) subUpdate.status = status;
        if (plan_type !== undefined) subUpdate.plan_type = plan_type;
        if (end_date) subUpdate.end_date = end_date;

        const { data: subData, error: subError } = await supabase
            .from('user_subscriptions')
            .update(subUpdate)
            .eq('id', id)
            .select()
            .single();

        if (subError) throw subError;

        // Recompute the user's membership from ALL their subscription rows (source of truth)
        // so an admin change ALWAYS reflects on the user side. A user is a member iff they
        // have at least one ACTIVE, non-expired subscription — this correctly handles users
        // with multiple rows (several pending + one active, etc.).
        if (subData && subData.user_id) {
            const { data: rows } = await supabase
                .from('user_subscriptions')
                .select('plan_type, status, end_date')
                .eq('user_id', subData.user_id)
                .eq('status', 'active');

            const now = Date.now();
            const activeRow = (rows || [])
                .filter((r) => !r.end_date || new Date(r.end_date).getTime() > now)
                .sort((a, b) => new Date(b.end_date || 0) - new Date(a.end_date || 0))[0];

            const { error: userErr } = await supabase
                .from('users')
                .update({
                    subscription_tier: activeRow ? activeRow.plan_type : null,
                    subscription_end_date: activeRow ? activeRow.end_date : null,
                })
                .eq('id', subData.user_id);
            if (userErr) console.error('⚠️ users membership sync failed:', userErr.message);
        }

        res.json({ success: true, message: 'Subscription updated successfully', data: subData });
    } catch (error) {
        console.error('Update subscription error:', error);
        res.status(500).json({ success: false, message: 'Failed to update subscription' });
    }
});

export default router;
