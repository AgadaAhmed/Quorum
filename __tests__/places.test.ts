import {
  titleForTime,
  titlePartForDate,
  TIME_TITLE_PARTS,
  mapGoogleTypesToCategory,
  searchPlaces,
  queryPlaces,
  localMatches,
  distanceKm,
  type Place,
} from '../lib/places';

// Mock the firebase functions callable layer.
const mockCallable = jest.fn();
jest.mock('firebase/functions', () => ({
  getFunctions: jest.fn(() => ({})),
  httpsCallable: () => mockCallable,
}));
jest.mock('../lib/firebase', () => ({ app: {}, functions: {} }));

describe('titlePartForDate', () => {
  const at = (h: number) => new Date(2026, 0, 1, h, 0, 0);
  it('maps hours to the right part', () => {
    expect(titlePartForDate(at(5))).toBe('Morning');
    expect(titlePartForDate(at(11))).toBe('Morning');
    expect(titlePartForDate(at(12))).toBe('Afternoon');
    expect(titlePartForDate(at(16))).toBe('Afternoon');
    expect(titlePartForDate(at(17))).toBe('Evening');
    expect(titlePartForDate(at(20))).toBe('Evening');
    expect(titlePartForDate(at(21))).toBe('Night');
    expect(titlePartForDate(at(23))).toBe('Night');
    expect(titlePartForDate(at(0))).toBe('Night');
    expect(titlePartForDate(at(4))).toBe('Night');
  });
});

describe('titleForTime', () => {
  it('formats "<Part> at <Venue>"', () => {
    expect(titleForTime('Villa Bar', new Date(2026, 0, 1, 21, 0))).toBe('Night at Villa Bar');
    expect(titleForTime('Cafe Neo', new Date(2026, 0, 1, 9, 0))).toBe('Morning at Cafe Neo');
  });
  it('exposes all four parts', () => {
    expect(TIME_TITLE_PARTS).toEqual(['Morning', 'Afternoon', 'Evening', 'Night']);
  });
});

describe('mapGoogleTypesToCategory', () => {
  it('maps known types to app categories', () => {
    expect(mapGoogleTypesToCategory(['bar'])).toBe('Party');
    expect(mapGoogleTypesToCategory(['night_club'])).toBe('Party');
    expect(mapGoogleTypesToCategory(['restaurant'])).toBe('Food');
    expect(mapGoogleTypesToCategory(['cafe', 'food'])).toBe('Food');
    expect(mapGoogleTypesToCategory(['gym'])).toBe('Sports');
    expect(mapGoogleTypesToCategory(['museum'])).toBe('Art');
    expect(mapGoogleTypesToCategory(['library'])).toBe('Study');
    expect(mapGoogleTypesToCategory(['park'])).toBe('Travel');
  });
  it('cinemas are Movies; arcades, bowling and the like are Gaming', () => {
    expect(mapGoogleTypesToCategory(['movie_theater', 'point_of_interest'])).toBe('Movies');
    expect(mapGoogleTypesToCategory(['video_arcade'])).toBe('Gaming');
    expect(mapGoogleTypesToCategory(['bowling_alley', 'bar'])).toBe('Gaming');
    expect(mapGoogleTypesToCategory(['karaoke'])).toBe('Party');
    expect(mapGoogleTypesToCategory(['live_music_venue', 'bar'])).toBe('Music');
    expect(mapGoogleTypesToCategory(['zoo'])).toBe('Travel');
  });
  it('returns empty string for unknown/empty', () => {
    expect(mapGoogleTypesToCategory(['plumber'])).toBe('');
    expect(mapGoogleTypesToCategory([])).toBe('');
    expect(mapGoogleTypesToCategory(undefined as any)).toBe('');
  });
});

describe('searchPlaces', () => {
  beforeEach(() => mockCallable.mockReset());

  it('normalizes proxy places into Place objects with mapped category', async () => {
    mockCallable.mockResolvedValue({
      data: {
        places: [
          { placeId: 'a', name: 'Villa Bar', address: '1 St', lat: 1, lng: 2, types: ['bar'], rating: 4.3, photoRef: 'places/a/photos/x', source: 'google', featured: false },
        ],
      },
    });
    const res = await searchPlaces({ lat: 1, lng: 2 }, 'Party');
    expect(res).toHaveLength(1);
    expect(res[0].name).toBe('Villa Bar');
    expect(res[0].category).toBe('Party');
    expect(res[0].photoRef).toBe('places/a/photos/x');
  });

  it('returns [] when proxy returns no places', async () => {
    mockCallable.mockResolvedValue({ data: { places: [] } });
    expect(await searchPlaces({ lat: 1, lng: 2 })).toEqual([]);
  });
});

describe('area / city from the proxy', () => {
  beforeEach(() => mockCallable.mockReset());
  it('keeps area and city for region tags', async () => {
    mockCallable.mockResolvedValue({
      data: { places: [{ placeId: 'r1', name: 'Marble', address: 'x', lat: 5, lng: 6, area: 'Rosebank', city: 'Johannesburg' }] },
    });
    const [p] = await searchPlaces({ lat: 5, lng: 6 }, 'Food');
    expect(p.area).toBe('Rosebank');
    expect(p.city).toBe('Johannesburg');
  });
});

describe('queryPlaces (search as you type)', () => {
  beforeEach(() => mockCallable.mockReset());
  it('ignores one-letter queries without calling the server', async () => {
    expect(await queryPlaces({ lat: 1, lng: 2 }, 'a')).toEqual([]);
    expect(mockCallable).not.toHaveBeenCalled();
  });
  it('calls placesQuery with the trimmed, lower-cased text and keeps thumbnails', async () => {
    mockCallable.mockResolvedValue({
      data: { places: [{ placeId: 'q1', name: 'Kitchener’s', address: 'Braamfontein', lat: 1, lng: 2, thumbUrl: 'https://t/1.jpg' }] },
    });
    const rows = await queryPlaces({ lat: 1, lng: 2 }, '  Kitch  ');
    expect(mockCallable).toHaveBeenCalledWith({ lat: 1, lng: 2, q: 'kitch' });
    expect(rows[0].thumbUrl).toBe('https://t/1.jpg');
  });
  it('returns [] when the call fails', async () => {
    mockCallable.mockRejectedValue(new Error('offline'));
    expect(await queryPlaces({ lat: 9, lng: 9 }, 'nowhere')).toEqual([]);
  });
});

describe('localMatches', () => {
  it('matches places already loaded this session, best name match first', async () => {
    mockCallable.mockReset();
    mockCallable.mockResolvedValue({
      data: {
        places: [
          { placeId: 'l1', name: 'The Great Room', address: 'Sandton', lat: 1, lng: 1 },
          { placeId: 'l2', name: 'Great Dane', address: 'Joburg', lat: 1, lng: 1 },
        ],
      },
    });
    await searchPlaces({ lat: 7.7, lng: 7.7 }, 'Music');
    expect(localMatches('great').map((p) => p.placeId)).toEqual(['l2', 'l1']);
    expect(localMatches('g')).toEqual([]);
  });
});

describe('distanceKm', () => {
  it('is about 111 km per degree of latitude', () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.2, 0);
  });
});
