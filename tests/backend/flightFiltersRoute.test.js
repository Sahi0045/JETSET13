import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * POST /api/chat/flight-filters: a sentence and the facts of the results page
 * in, the filters it asks for out - checked against the page, and nothing
 * about the customer sent to Gemini.
 */

const { generateJson } = vi.hoisted(() => ({ generateJson: vi.fn() }));

vi.mock('../../backend/services/gemini.service.js', () => ({ default: { generateJson } }));

const { default: flightFiltersRoutes } = await import('../../backend/routes/flightFilters.routes.js');
const { FILTER_SCHEMA } = await import('../../backend/services/flightFilterAi.js');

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

const ask = (body) => request(app).post('/api/chat/flight-filters').send(body);

beforeEach(() => {
  generateJson.mockReset();
});

describe('POST /api/chat/flight-filters', () => {
  it('answers with the checked filters', async () => {
    generateJson.mockResolvedValue({ airlines: ['Emirates', 'IndiGo'], stops: [0] });

    const res = await ask({ text: 'nonstop on IndiGo or Emirates', context });

    expect(res.status).toBe(200);
    expect(res.body.filters).toEqual({ airlines: ['IndiGo'], stops: [0] });
    expect(res.body.notes).toContain('No Emirates flights in these results.');
    expect(res.body.sort).toBeNull();
    expect(res.body.newSearch).toBeNull();
  });

  it('asks Gemini for every field in a fixed order, stops first', () => {
    expect(FILTER_SCHEMA.propertyOrdering).toEqual(Object.keys(FILTER_SCHEMA.properties));
    expect(FILTER_SCHEMA.propertyOrdering[0]).toBe('stops');
  });

  it('sends only the sentence and the page facts', async () => {
    generateJson.mockResolvedValue({});

    await ask({ text: 'evening flights', context: { ...context, email: 'riya@example.com', name: 'Riya Sharma' } });

    const { prompt } = generateJson.mock.calls[0][0];
    expect(prompt).toContain('evening flights');
    expect(prompt).toContain('IndiGo');
    expect(prompt).not.toContain('riya@example.com');
    expect(prompt).not.toContain('Riya Sharma');
  });

  it('refuses an empty or too-long sentence', async () => {
    expect((await ask({ text: '   ', context })).status).toBe(400);
    expect((await ask({ text: 'x'.repeat(301), context })).status).toBe(400);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('refuses a context without airlines', async () => {
    const { airlines, ...withoutAirlines } = context;
    expect((await ask({ text: 'nonstop', context: withoutAirlines })).status).toBe(400);
  });

  it('asks once more when Gemini is busy', async () => {
    generateJson
      .mockRejectedValueOnce(new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'))
      .mockResolvedValueOnce({ stops: [0] });

    const res = await ask({ text: 'nonstop', context });

    expect(res.status).toBe(200);
    expect(res.body.filters).toEqual({ stops: [0] });
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it('does not ask again after a timeout', async () => {
    generateJson.mockRejectedValue(new Error('Gemini timed out after 6000 ms'));

    expect((await ask({ text: 'nonstop', context })).status).toBe(503);
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

  it('answers 503 when Gemini fails', async () => {
    generateJson.mockRejectedValue(new Error('Gemini timed out'));

    const res = await ask({ text: 'nonstop', context });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Couldn't read that, please use the filters." });
  });
});
