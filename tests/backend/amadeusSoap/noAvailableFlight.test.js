import express from 'express';
import request from 'supertest';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../../backend/middleware/errorHandler.js';
import { inspectReply } from '../../../backend/services/amadeusSoap/errors.js';
import { parseSoap, unwrapEnvelope } from '../../../backend/services/amadeusSoap/parseXml.js';

/**
 * Amadeus answers 977 "No available flight found for the requested segment"
 * when no flight exists for the search: a British Airways-only search on our
 * office (PDT and PRD, 6 Dec 2026). The catalogue knew 931 but not 977, so it
 * fell through to "Flight service temporarily unavailable" (502) and the page
 * showed an outage instead of "No flights found".
 */

// The reply as PDT returned it on 7 Dec 2026 (JFK-LHR, 10 Feb 2027, BA only).
const xml977 = '<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Header/><soap:Body><Fare_MasterPricerTravelBoardSearchReply xmlns="http://xml.amadeus.com/FMPTBR_24_6_1A"><errorMessage><applicationError><applicationErrorDetail><error>977</error></applicationErrorDetail></applicationError><errorMessageText><freeTextQualification><textSubjectQualifier>1</textSubjectQualifier></freeTextQualification><description>No available flight found for the requested segment 1</description></errorMessageText></errorMessage></Fare_MasterPricerTravelBoardSearchReply></soap:Body></soap:Envelope>';

const reply = (xml) => ({ status: 200, data: xml, headers: {} });

const makeApp = async () => {
  const routes = (await import('../../../backend/routes/flight.routes.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/flights', routes);
  app.use(errorHandler);
  return app;
};

beforeEach(() => {
  vi.stubEnv('AMADEUS_WS_ENDPOINT', 'https://node.test.invalid/1ASIWTEST');
  vi.stubEnv('AMADEUS_WS_USERNAME', 'WSTEST');
  vi.stubEnv('AMADEUS_WS_PASSWORD', 'pw');
  vi.stubEnv('AMADEUS_WS_OFFICE_ID', 'SCK1S2400');
  vi.stubEnv('AMADEUS_WS_ENABLED', 'true');
  vi.resetModules();
});

describe('977 "No available flight found"', () => {
  it('is an empty search, not an error', () => {
    const { body } = unwrapEnvelope(parseSoap(xml977));
    const status = inspectReply(body.Fare_MasterPricerTravelBoardSearchReply, 'Fare_MasterPricerTravelBoardSearch');

    expect(status).toMatchObject({ empty: true });
    expect(status.error).toBeUndefined();
  });

  it('answers the search with no flights, not an outage', async () => {
    axios.post.mockResolvedValue(reply(xml977));
    const app = await makeApp();

    const res = await request(app).post('/api/flights/search')
      .send({ from: 'JFK', to: 'LHR', departDate: '2027-02-10', adults: 1, includedAirlineCodes: ['BA'] });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
    expect(JSON.stringify(res.body)).not.toMatch(/temporarily unavailable/i);
  });
});
