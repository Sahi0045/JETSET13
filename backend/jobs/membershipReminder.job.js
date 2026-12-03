/**
 * Emails a member before their pass ends: 7 days before, and again the day
 * before. Membership is a prepaid pass with no automatic charge (owner's
 * decision, 2026-12-04), so this email is the renewal.
 *
 * Only the pass that ends last counts: a member who has already bought the
 * next pass is not reminded about the one it follows. Each reminder is claimed
 * in `booking_alert_log` before it is sent, as the booking feed claims its
 * posts, so a reminder goes out once however many servers run the job.
 */
import supabase from '../config/supabase.js';
import { sendEmail } from '../services/emailService.js';
import { renderBrandedEmail, paragraph } from '../services/emailTemplate.js';
import { isUsableEmail } from '../../shared/email.js';
import { alarmsMayRun } from './needsReviewAlert.job.js';
import { queueEnvironment } from '../utils/queueEnvironment.js';
import { MEMBERSHIP_TIERS } from '../config/membershipTiers.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DEFAULT_INTERVAL_MS = HOUR;
const FIRST_RUN_DELAY_MS = 2 * 60 * 1000;
const STALE_CLAIM_MS = 30 * 60 * 1000;
const LOG_TABLE = 'booking_alert_log';
const SITE = 'https://www.jetsetterss.com';

const log = (msg, extra = {}) => console.log(`[MembershipReminder] ${msg}`, extra);

const timeOf = (value) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
};

/**
 * The reminders due now, from every active pass: for each member, the pass
 * that ends last, if it ends within 7 days. `kind` is '1d' inside the last
 * day, else '7d'.
 *
 * @returns {Array<{ key: string, kind: '7d'|'1d', pass: object }>}
 */
export function remindersDue(passes, now = Date.now()) {
  const latest = new Map();
  for (const pass of passes || []) {
    const end = timeOf(pass?.end_date);
    if (end === null || end <= now || !Object.hasOwn(MEMBERSHIP_TIERS, pass.plan_type)) continue;
    const kept = latest.get(pass.user_id);
    if (!kept || end > timeOf(kept.end_date)) latest.set(pass.user_id, pass);
  }
  return [...latest.values()]
    .filter((pass) => timeOf(pass.end_date) - now <= 7 * DAY)
    .map((pass) => {
      const kind = timeOf(pass.end_date) - now <= DAY ? '1d' : '7d';
      return { key: `membership-reminder:${pass.id}:${kind}`, kind, pass };
    });
}

/** The reminder email for a pass. */
export function reminderEmail(pass, kind) {
  const ends = new Date(pass.end_date).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const rate = Math.round((MEMBERSHIP_TIERS[pass.plan_type]?.discountRate || 0) * 100);
  const subject = kind === '1d' ? 'Your Jetsetters membership ends tomorrow' : 'Your Jetsetters membership ends in a week';
  const html = renderBrandedEmail({
    preheader: `Your membership ends on ${ends}. Renew in one click to keep your member discount.`,
    headerLabel: 'Membership',
    heading: kind === '1d' ? 'Your membership ends tomorrow' : 'Your membership ends in a week',
    subheading: `It runs until ${ends}.`,
    contentHtml: [
      paragraph(`Your pass gives you ${rate}% off the Jetsetters service fee on every flight, priority support and member-only deals.`),
      paragraph('Membership does not renew on its own, so nothing will be charged. Buy another pass to keep your benefits: it starts when this one ends, so you lose no days by renewing early.'),
    ].join(''),
    cta: { text: 'Renew membership', url: `${SITE}/membership` },
  });
  const text = `${subject}. It runs until ${ends}. Membership does not renew on its own, so nothing will be charged. Renew at ${SITE}/membership`;
  return { subject, html, text };
}

export async function runOnce({ client = supabase, send = sendEmail, now = Date.now() } = {}) {
  const { data: passes, error } = await client
    .from('user_subscriptions')
    .select('id, user_id, plan_type, end_date, transaction_id')
    .eq('status', 'active');
  if (error) throw new Error(`could not read passes: ${error.message}`);

  const due = remindersDue(passes, now);
  if (due.length === 0) return { sent: 0 };

  const { data: logged, error: logError } = await client
    .from(LOG_TABLE)
    .select('event_key, posted_at, claimed_at')
    .in('event_key', due.map((reminder) => reminder.key));
  if (logError) throw new Error(`could not read ${LOG_TABLE}: ${logError.message}`);
  const stale = (logged || []).filter((row) => !row.posted_at && (timeOf(row.claimed_at) ?? 0) < now - STALE_CLAIM_MS);
  if (stale.length) await client.from(LOG_TABLE).delete().in('event_key', stale.map((row) => row.event_key)).is('posted_at', null);
  const taken = new Set((logged || []).filter((row) => !stale.includes(row)).map((row) => row.event_key));
  const fresh = due.filter((reminder) => !taken.has(reminder.key));
  if (fresh.length === 0) return { sent: 0 };

  const { data: claimed, error: claimError } = await client
    .from(LOG_TABLE)
    .upsert(fresh.map((reminder) => ({ event_key: reminder.key, booking_reference: reminder.pass.transaction_id || reminder.pass.id, kind: 'membership_reminder' })),
      { onConflict: 'event_key', ignoreDuplicates: true })
    .select('event_key');
  if (claimError) throw new Error(`could not claim reminders: ${claimError.message}`);
  const mine = new Set((claimed || []).map((row) => row.event_key));

  let sent = 0;
  for (const reminder of fresh.filter((candidate) => mine.has(candidate.key))) {
    const { data: member } = await client.from('users').select('email').eq('id', reminder.pass.user_id).maybeSingle();
    if (isUsableEmail(member?.email)) {
      try {
        await send({ to: member.email, ...reminderEmail(reminder.pass, reminder.kind) });
      } catch (sendError) {
        await client.from(LOG_TABLE).delete().eq('event_key', reminder.key).is('posted_at', null);
        log('send failed; will try again', { reminder: reminder.key, error: sendError.message });
        continue;
      }
      sent += 1;
    } else {
      log('no usable email; not reminded', { reminder: reminder.key });
    }
    await client.from(LOG_TABLE).update({ posted_at: new Date(now).toISOString() }).eq('event_key', reminder.key);
  }
  if (sent) log(`sent ${sent} reminder(s)`);
  return { sent };
}

export function startMembershipReminderJob({ intervalMs = DEFAULT_INTERVAL_MS, env = process.env } = {}) {
  if (!supabase) return { stop: () => {} };
  // Production only, unless asked for by name: a laptop shares production's
  // database and would email real members.
  if (!alarmsMayRun(env)) {
    log(`asleep: this is '${queueEnvironment(env)}', not production (set ALERT_JOBS=true to run it here)`);
    return { stop: () => {} };
  }

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runOnce();
    } catch (error) {
      log('tick failed', { error: error.message });
    } finally {
      running = false;
    }
  };

  const first = setTimeout(tick, FIRST_RUN_DELAY_MS);
  const timer = setInterval(tick, intervalMs);
  return { stop: () => { clearTimeout(first); clearInterval(timer); } };
}
