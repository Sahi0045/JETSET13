import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { destinationCityName, popularDestinationsFor } from '../../frontend/src/Pages/Common/flights/popularDestinations.js';

describe('the cheapest-fares cards name the city, not the airport', () => {
  it('says Bangkok, not Bangkok Suvarnabhumi', () => {
    expect(destinationCityName('BKK')).toBe('Bangkok');
    expect(destinationCityName('bkk')).toBe('Bangkok');
  });

  it('has a city name for every destination any visitor can be shown', () => {
    const source = readFileSync(path.resolve(process.cwd(), 'frontend/src/Pages/Common/flights/popularDestinations.js'), 'utf8');
    const pools = source.slice(0, source.indexOf('export const popularDestinationsFor'));
    const codes = [...new Set(pools.match(/'[A-Z]{3}'/g).map((quoted) => quoted.slice(1, 4)))];
    expect(codes.filter((code) => !destinationCityName(code))).toEqual([]);
    expect(popularDestinationsFor('IN', 'DEL')).toContain('BKK');
  });
});
