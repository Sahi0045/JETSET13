import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Buying a membership pass: the server sets the price, starts the pass only
 * when ARC confirms that price was paid, starts it once however many times the
 * payment is confirmed, and shows each member only their own membership.
 */
const { db, axiosMock } = vi.hoisted(() => {
  process.env.SUPABASE_URL = 'http://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test';
  process.env.ARC_PAY_MERCHANT_ID = 'TESTMERCHANT';
  process.env.ARC_PAY_API_PASSWORD = 'test-password';

  const tables = { user_subscriptions: [], users: [] };
  const failInsert = { value: false };

  const query = (table) => {
    const filters = [];
    let op = 'select';
    let patch = null;
    let returning = false;
    let order = null;
    let limit = null;
    const matches = (row) => filters.every(([column, value]) => row[column] === value);
    const run = () => {
      const rows = tables[table];
      if (op === 'insert') {
        if (failInsert.value) return { data: null, error: { message: 'insert failed' } };
        rows.push(...patch.map((row, i) => ({ id: `row-${rows.length + i + 1}`, ...row })));
        return { data: null, error: null };
      }
      if (op === 'delete') {
        tables[table] = rows.filter((row) => !matches(row));
        return { data: null, error: null };
      }
      if (op === 'update') {
        const hit = rows.filter(matches);
        hit.forEach((row) => Object.assign(row, patch));
        return { data: returning ? hit.map((row) => ({ ...row })) : null, error: null };
      }
      let found = rows.filter(matches);
      if (order) found = [...found].sort((a, b) => (order.ascending ? 1 : -1) * String(a[order.column]).localeCompare(String(b[order.column])));
      if (limit !== null) found = found.slice(0, limit);
      return { data: found.map((row) => ({ ...row })), error: null };
    };
    const chain = {
      select() { if (op === 'update') returning = true; return chain; },
      insert(rows) { op = 'insert'; patch = rows; return chain; },
      update(values) { op = 'update'; patch = values; return chain; },
      delete() { op = 'delete'; return chain; },
      eq(column, value) { filters.push([column, value]); return chain; },
      order(column, options = {}) { order = { column, ascending: options.ascending !== false }; return chain; },
      limit(n) { limit = n; return chain; },
      maybeSingle: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
      single: async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
      then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
    };
    return chain;
  };

  return {
    db: { tables, failInsert, client: { from: (table) => query(table) } },
    axiosMock: { post: vi.fn(), get: vi.fn() },
  };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: () => db.client }));
vi.mock('axios', () => ({ default: axiosMock }));
vi.mock('../../backend/middleware/auth.middleware.js', () => {
  const who = (req) => {
    const id = req.get('x-test-user');
    return id ? { id, email: `${id}@example.com` } : null;
  };
  return {
    protect: (req, res, next) => {
      const user = who(req);
      if (!user) return res.status(401).json({ success: false, message: 'Not authorized' });
      req.user = user;
      return next();
    },
    optionalProtect: (req, res, next) => { req.user = who(req); next(); },
    admin: (req, res, next) => next(),
  };
});

const { default: router } = await import('../../backend/routes/subscription.routes.js');
const app = express();
app.use(express.json());
app.use('/api/subscription', router);

const paidOrder = (amount, extra = {}) => ({ data: { status: 'CAPTURED', currency: 'USD', amount, transaction: [{ result: 'SUCCESS', transaction: { type: 'PAYMENT', amount } }], ...extra } });
const pending = (over = {}) => ({ id: 'p1', user_id: 'u1', plan_type: 'premium_annual', status: 'pending', end_date: '2026-12-04T10:00:00.000Z', transaction_id: 'SUB-1', ...over });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T10:00:00Z'));
  db.tables.user_subscriptions = [];
  db.tables.users = [{ id: 'u1', subscription_tier: 'free', subscription_end_date: null }, { id: 'u2', subscription_tier: 'free', subscription_end_date: null }];
  db.failInsert.value = false;
  axiosMock.post.mockReset().mockResolvedValue({ data: { session: { id: 'SESSION1' } } });
  axiosMock.get.mockReset();
});

afterEach(() => vi.useRealTimers());

describe('starting a membership checkout', () => {
  it('needs a signed-in member', async () => {
    const res = await request(app).post('/api/subscription/checkout').send({ planId: 'premium_annual' });

    expect(res.status).toBe(401);
    expect(axiosMock.post).not.toHaveBeenCalled();
  });

  it('charges the pass price whatever price the page sends, for the signed-in member only', async () => {
    const res = await request(app).post('/api/subscription/checkout').set('x-test-user', 'u1')
      .send({ planId: 'premium_annual', price: 0.01, userId: 'someone-else', email: 'x@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.checkoutUrl).toBe('https://api.arcpay.travel/checkout/pay/SESSION1');
    const sent = axiosMock.post.mock.calls[0][1];
    expect(sent.order).toMatchObject({ amount: '95.00', currency: 'USD' });
    expect(sent.customer.email).toBe('u1@example.com');
    expect(db.tables.user_subscriptions).toEqual([expect.objectContaining({ user_id: 'u1', plan_type: 'premium_annual', status: 'pending' })]);
  });

  it('refuses a plan the site does not sell', async () => {
    const res = await request(app).post('/api/subscription/checkout').set('x-test-user', 'u1').send({ planId: 'premium_lifetime', price: 1 });

    expect(res.status).toBe(400);
    expect(axiosMock.post).not.toHaveBeenCalled();
  });

  it('sends nobody to pay when the pass could not be saved', async () => {
    db.failInsert.value = true;
    const res = await request(app).post('/api/subscription/checkout').set('x-test-user', 'u1').send({ planId: 'premium_monthly' });

    expect(res.status).toBe(500);
    expect(res.body.checkoutUrl).toBeUndefined();
  });
});

describe('confirming the payment', () => {
  const complete = (user = 'u1') => {
    const call = request(app).post('/api/subscription/complete');
    return (user ? call.set('x-test-user', user) : call).send({ transactionId: 'SUB-1' });
  };

  it('starts a 12-month pass when ARC took $95', async () => {
    db.tables.user_subscriptions = [pending()];
    axiosMock.get.mockResolvedValue(paidOrder(95));

    const res = await complete();

    expect(res.body).toEqual({ success: true, alreadyActive: false });
    expect(db.tables.user_subscriptions[0]).toMatchObject({ status: 'active', end_date: '2027-12-04T10:00:00.000Z' });
    expect(db.tables.users[0]).toMatchObject({ subscription_tier: 'premium_annual', subscription_end_date: '2027-12-04T10:00:00.000Z' });
  });

  it('does not start a pass that was paid one cent', async () => {
    db.tables.user_subscriptions = [pending()];
    axiosMock.get.mockResolvedValue(paidOrder(0.01));

    const res = await complete();

    expect(res.body.success).toBe(false);
    expect(db.tables.user_subscriptions[0].status).toBe('pending');
  });

  it('adds a renewal to the end of the pass still running', async () => {
    db.tables.user_subscriptions = [
      { id: 'a1', user_id: 'u1', plan_type: 'premium_monthly', status: 'active', end_date: '2026-12-20T00:00:00.000Z', transaction_id: 'SUB-0' },
      pending(),
    ];
    axiosMock.get.mockResolvedValue(paidOrder(95));

    await complete();

    expect(db.tables.user_subscriptions[1]).toMatchObject({ status: 'active', end_date: '2027-12-20T00:00:00.000Z' });
  });

  it('starts the pass once when the payment is confirmed twice', async () => {
    db.tables.user_subscriptions = [pending()];
    axiosMock.get.mockResolvedValue(paidOrder(95));

    await complete();
    const again = await complete();

    expect(again.body).toEqual({ success: true, alreadyActive: true });
    expect(db.tables.user_subscriptions[0].end_date).toBe('2027-12-04T10:00:00.000Z');
  });

  it("refuses another member's payment", async () => {
    db.tables.user_subscriptions = [pending()];
    axiosMock.get.mockResolvedValue(paidOrder(95));

    const res = await complete('u2');

    expect(res.status).toBe(403);
    expect(db.tables.user_subscriptions[0].status).toBe('pending');
  });

  it('holds the webhook to the same check', async () => {
    db.tables.user_subscriptions = [pending()];
    axiosMock.get.mockResolvedValue(paidOrder(9.99));

    const res = await request(app).post('/api/subscription/webhook').send({ orderId: 'SUB-1' });

    expect(res.body.success).toBe(false);
    expect(db.tables.user_subscriptions[0].status).toBe('pending');
  });
});

describe('membership status', () => {
  it('shows a member their own pass', async () => {
    db.tables.user_subscriptions = [{ id: 'a1', user_id: 'u1', plan_type: 'premium_annual', status: 'active', end_date: '2027-03-01T00:00:00.000Z', transaction_id: 'SUB-0' }];

    const res = await request(app).get('/api/subscription/status/u1').set('x-test-user', 'u1');

    expect(res.body.data).toEqual({ subscription_tier: 'premium_annual', subscription_end_date: '2027-03-01T00:00:00.000Z', active: true });
  });

  it('shows an expired pass as no membership, with when it ended', async () => {
    db.tables.user_subscriptions = [{ id: 'a1', user_id: 'u1', plan_type: 'premium_monthly', status: 'active', end_date: '2026-07-28T09:36:00.000Z', transaction_id: 'SUB-0' }];

    const res = await request(app).get('/api/subscription/status').set('x-test-user', 'u1');

    expect(res.body.data).toEqual({ subscription_tier: null, subscription_end_date: '2026-07-28T09:36:00.000Z', active: false });
  });

  it("will not show anyone else's membership", async () => {
    expect((await request(app).get('/api/subscription/status/u1').set('x-test-user', 'u2')).status).toBe(403);
    expect((await request(app).get('/api/subscription/status/u1')).status).toBe(401);
  });
});
