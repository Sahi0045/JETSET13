import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * POST /api/chat/flight-filters: a sentence and the facts of the results page
 * in, the filters it asks for out - read by Claude Haiku, checked against the
 * page, and nothing about the customer sent.
 */

const { parse, clientOptions } = vi.hoisted(() => ({ parse: vi.fn(), clientOptions: [] }));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function Anthropic(options) {
    clientOptions.push(options);
    this.messages = { parse };
  }),
}));

const { default: flightFiltersRoutes } = await import('../../backend/routes/flightFilters.routes.js');

const app = express();
app.use(express.json());
app.use('/api/chat/flight-filters', flightFiltersRoutes);

const context = {
  currency: 'USD',
  price: { min: 0, max: 1200 },
  airlines: ['IndiGo', 'Air India'],
  originAirports: ['DEL'],
  destAirports: ['BLR'],
  roundTrip: false,
  departDate: '2026-12-17',
  today: '2026-12-02',
};

const NOTHING = {
  stops: null, airlines: null, outboundFrom: null, outboundTo: null, returnFrom: null, returnTo: null,
  priceMin: null, priceMax: null, priceCurrency: null, maxJourneyHours: null, maxLayoverHours: null,
  baggage: null, refundable: null, originAirports: null, destAirports: null, sort: null, newDate: null, otherCity: null,
};

const claudeSays = (fields) => parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: { ...NOTHING, ...fields } });

const ask = (body) => request(app).post('/api/chat/flight-filters').send(body);

beforeEach(() => {
  parse.mockReset();
});

describe('POST /api/chat/flight-filters', () => {
  it('answers with the checked filters', async () => {
    claudeSays({ airlines: ['Emirates', 'IndiGo'], stops: [0] });

    const res = await ask({ text: 'nonstop on IndiGo or Emirates', context });

    expect(res.status).toBe(200);
    expect(res.body.filters).toEqual({ airlines: ['IndiGo'], stops: [0] });
    expect(res.body.notes).toContain('No Emirates flights in these results.');
    expect(res.body.sort).toBeNull();
    expect(res.body.newSearch).toBeNull();
  });

  it('asks Claude Haiku 5.5 for the answer in a fixed shape, with thinking off and no temperature', async () => {
    claudeSays({});

    await ask({ text: 'nonstop', context });

    const call = parse.mock.calls[0][0];
    expect(call.model).toBe('claude-haiku-5-5');
    expect(call.thinking).toEqual({ type: 'disabled' });
    expect(call.output_config.effort).toBe('low');
    expect(call.output_config.format.type).toBe('json_schema');
    expect(call).not.toHaveProperty('temperature');
    expect(clientOptions.at(-1)).toEqual({ timeout: 8000, maxRetries: 1 });
  });

  it('sends only the sentence and the page facts', async () => {
    claudeSays({});

    await ask({ text: 'evening flights', context: { ...context, email: 'riya@example.com', name: 'Riya Sharma' } });

    const { system, messages } = parse.mock.calls[0][0];
    const sent = `${system}\n${JSON.stringify(messages)}`;
    expect(messages[0].content).toContain('<request>evening flights</request>');
    expect(messages[0].content).toContain('IndiGo');
    expect(sent).not.toContain('riya@example.com');
    expect(sent).not.toContain('Riya Sharma');
  });

  it('refuses an empty or too-long sentence', async () => {
    expect((await ask({ text: '   ', context })).status).toBe(400);
    expect((await ask({ text: 'x'.repeat(301), context })).status).toBe(400);
    expect(parse).not.toHaveBeenCalled();
  });

  it('refuses a context without airlines', async () => {
    const { airlines, ...withoutAirlines } = context;
    expect((await ask({ text: 'nonstop', context: withoutAirlines })).status).toBe(400);
  });

  it('answers 503 when the call fails', async () => {
    parse.mockRejectedValue(new Error('Request timed out.'));

    const res = await ask({ text: 'nonstop', context });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Couldn't read that, please use the filters." });
  });

  it('answers 503 when Claude declines or gives no answer', async () => {
    parse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null });
    expect((await ask({ text: 'nonstop', context })).status).toBe(503);

    parse.mockResolvedValue({ stop_reason: 'max_tokens', parsed_output: null });
    expect((await ask({ text: 'nonstop', context })).status).toBe(503);
  });
});
