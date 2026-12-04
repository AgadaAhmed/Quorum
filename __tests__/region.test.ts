import { regionFor, regionOf } from '../lib/region';

describe('regionOf', () => {
  it('pulls "Suburb · City" out of a South African address', () => {
    expect(regionOf('12 Keyes Ave, Rosebank, Johannesburg, 2196, South Africa')).toBe('Rosebank · Johannesburg');
  });
  it('drops provinces and postcodes glued to the city', () => {
    expect(regionOf('Shop 4, Cavendish Square, Claremont, Cape Town 7708, Western Cape, South Africa')).toBe('Claremont · Cape Town');
  });
  it('returns nothing for a bare place name', () => {
    expect(regionOf('Zoo Lake')).toBe('');
    expect(regionOf('')).toBe('');
    expect(regionOf(undefined)).toBe('');
  });
});

describe('regionFor', () => {
  it('prefers Google area/city fields over parsing the address', () => {
    expect(regionFor({ area: 'Sea Point', city: 'Cape Town', address: '1 Main Rd, Elsewhere, Durban' })).toBe('Sea Point · Cape Town');
  });
  it('does not repeat a city that is also the area', () => {
    expect(regionFor({ area: 'Durban', city: 'Durban' })).toBe('Durban');
  });
  it('falls back to the address', () => {
    expect(regionFor({ address: '5 Long St, Gardens, Cape Town, 8001, South Africa' })).toBe('Gardens · Cape Town');
  });
});
