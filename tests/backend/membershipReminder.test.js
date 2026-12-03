import { describe, expect, it, vi } from 'vitest';
import { reminderEmail, remindersDue, runOnce } from '../../backend/jobs/membershipReminder.job.js';

/**
 * A member is emailed 7 days before their pass ends and again the day before,
 * once each, about the pass that ends last - the renewal for a prepaid pass
 * that never charges on its own.
 */
const now = Date.parse('2026-12-04T10:00:00Z');
const at = (days) => new Date(now + days * 86400000).toISOString();
const pass = (over = {}) => ({ id: 'p1', user_id: 'u1', plan_type: 'premium_annual', end_date: at(5), transaction_id: 'SUB-1', ...over });

describe('which reminders are due', () => {
  it('sends the week reminder inside the last 7 days and the day reminder inside the last day', () => {
    expect(remindersDue([pass({ end_date: at(5) })], now)).toEqual([expect.objectContaining({ kind: '7d', key: 'membership-reminder:p1:7d' })]);
    expect(remindersDue([pass({ end_date: at(0.5) })], now)).toEqual([expect.objectContaining({ kind: '1d', key: 'membership-reminder:p1:1d' })]);
  });

  it('sends nothing for a pass ending later, or one already ended', () => {
    expect(remindersDue([pass({ end_date: at(9) }), pass({ id: 'p2', user_id: 'u2', end_date: at(-1) })], now)).toEqual([]);
  });

  it('does not remind a member who has already bought the next pass', () => {
    expect(remindersDue([pass({ end_date: at(3) }), pass({ id: 'p2', end_date: at(368) })], now)).toEqual([]);
  });
});

describe('the reminder email', () => {
  it('says when it ends, that nothing will be charged, and links to renew', () => {
    const email = reminderEmail(pass({ end_date: '2026-12-11T10:00:00.000Z' }), '7d');

    expect(email.subject).toBe('Your Jetsetters membership ends in a week');
    expect(email.text).toContain('Friday, December 11, 2026');
    expect(email.text).toContain('nothing will be charged');
    expect(email.html).toContain('https://www.jetsetterss.com/membership');
    expect(email.html).toContain('10% off the Jetsetters service fee');
  });
});

describe('sending', () => {
  const clientWith = ({ passes, log = [], email = 'asha@example.com' }) => {
    const query = (table) => {
      const state = { filters: [], op: 'select' };
      const run = () => {
        if (table === 'user_subscriptions') return { data: passes, error: null };
        if (table === 'users') return { data: [{ email }], error: null };
        if (state.op === 'upsert') {
          const fresh = state.rows.filter((row) => !log.some((l) => l.event_key === row.event_key));
          log.push(...fresh.map((row) => ({ ...row, posted_at: null, claimed_at: new Date(now).toISOString() })));
          return { data: fresh.map((row) => ({ event_key: row.event_key })), error: null };
        }
        if (state.op === 'update') {
          log.filter((l) => state.filters.every(([c, v]) => l[c] === v)).forEach((l) => Object.assign(l, state.values));
          return { data: null, error: null };
        }
        if (state.op === 'delete') return { data: null, error: null };
        const keys = state.in || [];
        return { data: log.filter((l) => keys.includes(l.event_key)), error: null };
      };
      const chain = {
        select: () => chain,
        eq: (column, value) => { state.filters.push([column, value]); return chain; },
        in: (column, values) => { state.in = values; return chain; },
        is: () => chain,
        upsert: (rows) => { state.op = 'upsert'; state.rows = rows; return chain; },
        update: (values) => { state.op = 'update'; state.values = values; return chain; },
        delete: () => { state.op = 'delete'; return chain; },
        maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
        then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
      };
      return chain;
    };
    return { from: query, log };
  };

  it('emails the member once, however often the job runs', async () => {
    const client = clientWith({ passes: [pass({ end_date: at(5) })] });
    const send = vi.fn(async () => {});

    expect(await runOnce({ client, send, now })).toEqual({ sent: 1 });
    expect(await runOnce({ client, send, now })).toEqual({ sent: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'asha@example.com', subject: 'Your Jetsetters membership ends in a week' });
  });
});
