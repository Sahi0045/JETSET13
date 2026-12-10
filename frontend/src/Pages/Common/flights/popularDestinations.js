const POPULAR_BY_COUNTRY = {
  IN: ['BOM', 'BLR', 'GOI', 'JAI', 'CCU', 'HYD', 'MAA', 'DXB', 'BKK', 'SIN'],
  US: ['LAX', 'JFK', 'ORD', 'SFO', 'MIA', 'LHR', 'CDG', 'NRT', 'CUN', 'HNL'],
  GB: ['CDG', 'BCN', 'AMS', 'DXB', 'JFK', 'FCO', 'IST', 'ATH', 'LIS', 'BKK'],
  AE: ['BOM', 'DEL', 'LHR', 'BKK', 'IST', 'CDG', 'SIN', 'JFK', 'CAI', 'KUL'],
  CA: ['YVR', 'YYZ', 'YUL', 'JFK', 'LAX', 'LHR', 'CDG', 'CUN', 'MIA', 'HNL'],
  AU: ['SYD', 'MEL', 'BNE', 'AKL', 'SIN', 'DPS', 'NRT', 'LAX', 'LHR', 'HNL'],
};

const INTERNATIONAL = ['LHR', 'CDG', 'JFK', 'DXB', 'IST', 'SIN', 'BKK', 'FCO', 'BCN', 'NRT', 'LAX'];

/** Destinations for the "Cheapest fares from" block, for a visitor's country and home airport. */
export const popularDestinationsFor = (countryCode, origin) =>
  (POPULAR_BY_COUNTRY[String(countryCode || '').toUpperCase()] || INTERNATIONAL).filter((code) => code !== origin);

// City names for the cards: the airport list names airports ("Bangkok Suvarnabhumi").
const CITY_NAMES = {
  BOM: 'Mumbai', BLR: 'Bengaluru', GOI: 'Goa', JAI: 'Jaipur', CCU: 'Kolkata', HYD: 'Hyderabad', MAA: 'Chennai',
  DXB: 'Dubai', BKK: 'Bangkok', SIN: 'Singapore', LAX: 'Los Angeles', JFK: 'New York', ORD: 'Chicago',
  SFO: 'San Francisco', MIA: 'Miami', LHR: 'London', CDG: 'Paris', NRT: 'Tokyo', CUN: 'Cancún', HNL: 'Honolulu',
  BCN: 'Barcelona', AMS: 'Amsterdam', FCO: 'Rome', IST: 'Istanbul', ATH: 'Athens', LIS: 'Lisbon', DEL: 'New Delhi',
  CAI: 'Cairo', KUL: 'Kuala Lumpur', YVR: 'Vancouver', YYZ: 'Toronto', YUL: 'Montréal', SYD: 'Sydney',
  MEL: 'Melbourne', BNE: 'Brisbane', AKL: 'Auckland', DPS: 'Bali',
};

export const destinationCityName = (code) => CITY_NAMES[String(code || '').toUpperCase()] || null;
