import { MEMBERSHIP_TIERS } from '../config/membershipTiers.js';
import { orderVoided } from '../utils/arcTransactions.js';

/** A pass the site sells, or null. Price and length are the server's, never the page's. */
export const planFor = (planId) => (Object.hasOwn(MEMBERSHIP_TIERS, planId) ? MEMBERSHIP_TIERS[planId] : null);

/**
 * `months` after `from`, as an ISO string. A day the target month does not
 * have lands on that month's last day: a pass bought on 31 January ends on
 * 28 (or 29) February, not on 3 March.
 */
export function addMonths(from, months) {
  const start = new Date(from);
  const day = start.getUTCDate();
  const end = new Date(start);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end.toISOString();
}

/** When a pass bought now ends: after the running pass if there is one, else after now. */
export function membershipEndAfter({ now = new Date(), currentEnd, months }) {
  const running = currentEnd ? new Date(currentEnd) : null;
  const from = running && Number.isFinite(running.getTime()) && running > now ? running : now;
  return addMonths(from, months);
}

const succeeded = (t) => t?.result === 'SUCCESS' || t?.response?.gatewayCode === 'APPROVED';
const amountOf = (t) => Number(t?.transaction?.amount) || 0;

/**
 * What an ARC order paid and still holds, in USD: successful payments and
 * captures less successful refunds, nothing once voided. The merchant settles
 * only in USD, so an order in any other currency paid nothing we can count.
 */
export function paidOnArcOrder(order) {
  if (!order || String(order.currency || 'USD').toUpperCase() !== 'USD' || orderVoided(order)) return 0;
  const txns = Array.isArray(order.transaction) ? order.transaction : [];
  const captures = txns.filter((t) => succeeded(t) && ['PAYMENT', 'CAPTURE'].includes(t?.transaction?.type));
  const captured = captures.length
    ? captures.reduce((sum, t) => sum + amountOf(t), 0)
    : (String(order.status).toUpperCase() === 'CAPTURED' ? Number(order.amount) || 0 : 0);
  const refunded = txns.filter((t) => t?.result === 'SUCCESS' && t?.transaction?.type === 'REFUND').reduce((sum, t) => sum + amountOf(t), 0);
  return Math.round((captured - refunded) * 100) / 100;
}
