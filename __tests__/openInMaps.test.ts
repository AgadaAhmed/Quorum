const mockOpenURL = jest.fn((_url: string) => Promise.resolve());
let mockOS = 'android';
jest.mock('react-native', () => ({
  Linking: { openURL: (u: string) => mockOpenURL(u) },
  Platform: { get OS() { return mockOS; }, select: (o: Record<string, unknown>) => (o[mockOS] ?? o.default) },
}));

import { mapsUrl, openInMaps } from '../lib/openInMaps';

beforeEach(() => mockOpenURL.mockClear());

describe('mapsUrl', () => {
  it('uses a Google Maps place link on Android when a placeId is known', () => {
    mockOS = 'android';
    expect(mapsUrl({ name: 'Menya Ramen', placeId: 'abc 1', lat: -26.1, lng: 28.0 })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Menya%20Ramen&query_place_id=abc%201',
    );
  });

  it('uses a geo: query for a plain address on Android', () => {
    mockOS = 'android';
    expect(mapsUrl({ address: '12 Main Rd, Soweto' })).toBe('geo:0,0?q=12%20Main%20Rd%2C%20Soweto');
  });

  it('uses coordinates when that is all there is', () => {
    mockOS = 'android';
    expect(mapsUrl({ lat: -26.2, lng: 28.04 })).toBe('geo:-26.2,28.04?q=-26.2,28.04');
  });

  it('uses Apple Maps on iOS, with the name and coordinates', () => {
    mockOS = 'ios';
    expect(mapsUrl({ name: 'Green Point', lat: -33.9, lng: 18.4 })).toBe(
      'http://maps.apple.com/?q=Green%20Point&ll=-33.9,18.4',
    );
    expect(mapsUrl({ address: 'Maboneng, Johannesburg' })).toBe('http://maps.apple.com/?q=Maboneng%2C%20Johannesburg');
  });

  it('returns null when there is nothing to search for', () => {
    expect(mapsUrl({})).toBeNull();
    expect(mapsUrl({ address: '   ' })).toBeNull();
  });
});

it('openInMaps opens the url and reports success', async () => {
  mockOS = 'android';
  await expect(openInMaps({ address: 'Rosebank' })).resolves.toBe(true);
  expect(mockOpenURL).toHaveBeenCalledWith('geo:0,0?q=Rosebank');
  await expect(openInMaps({})).resolves.toBe(false);
});
