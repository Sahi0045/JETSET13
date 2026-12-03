import api from '../api';

/**
 * Membership calls, made as the signed-in member: the session cookie and the
 * CSRF token travel with them (api.js), and the server reads who is buying
 * from the session. The pass price is the server's; the page sends only which
 * pass.
 */
class SubscriptionService {
    async createCheckoutSession({ planId }) {
        try {
            const response = await api.post('subscription/checkout', { planId, returnOrigin: window.location.origin });
            return response.data;
        } catch (error) {
            return {
                success: false,
                message: error.response?.data?.message || error.message,
                httpStatus: error.response?.status,
            };
        }
    }

    // The signed-in member's own membership.
    async getStatus(userId) {
        try {
            if (!userId) return { success: false, message: 'User ID required' };
            const response = await api.get('subscription/status');
            return response.data;
        } catch (error) {
            return {
                success: false,
                message: error.response?.data?.message || 'Failed to fetch status'
            };
        }
    }

    async completeAfterPayment(transactionId) {
        try {
            if (!transactionId) return { success: false, message: 'transactionId required' };
            const response = await api.post('subscription/complete', { transactionId: String(transactionId).trim() });
            return response.data;
        } catch (error) {
            const status = error.response?.status;
            const msg = error.response?.data?.message || error.message;
            return { success: false, message: msg, httpStatus: status };
        }
    }
}

export default new SubscriptionService();
