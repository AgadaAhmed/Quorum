import {
  NO_FILTERS, bookingAction, filtersOn, hoursLine, openState, openingCheck, passesFilters, priceText, type VenueDetails,
} from '../lib/venueCore';

// A bar in SAST (UTC+2): Tue–Thu 16:00–23:00, Fri 16:00 → Sat 02:00, Sat 12:00 → Sun 02:00.
const bar: VenueDetails = {
  utcOffset: 120,
  hours: [
    { o: [2, 960], c: [2, 1380] }, { o: [3, 960], c: [3, 1380] }, { o: [4, 960], c: [4, 1380] },
    { o: [5, 960], c: [6, 120] }, { o: [6, 720], c: [0, 120] },
  ],
  priceLevel: 2, kids: false, dogs: true, wheelchair: null, reservable: true, website: 'https://bar.example',
};
// 2026-10-16 is a Friday. sast(d, h, m) = that wall-clock time in Johannesburg.
const sast = (day: number, h: number, m = 0) => Date.UTC(2026, 9, day, h - 2, m);

describe('opening hours', () => {
  it('is open inside a period and says when it closes', () => {
    expect(openState(bar, sast(15, 18))).toEqual({ open: true, minsToClose: 300, closesAt: 4 * 1440 + 1380 });
  });
  it('handles periods past midnight and across the week end', () => {
    expect(openState(bar, sast(17, 1))?.open).toBe(true); // Sat 01:00 (Friday's late night)
    expect(openState(bar, sast(18, 1))?.open).toBe(true); // Sun 01:00 (Saturday's, past the week's end)
    expect(openState(bar, sast(18, 3))?.open).toBe(false); // Sun 03:00
  });
  it('knows the next opening', () => {
    expect(openState(bar, sast(19, 10))).toEqual({ open: false, minsToOpen: 24 * 60 + 360, opensAt: 2 * 1440 + 960 });
  });
  it('unknown hours are unknown', () => {
    expect(openState({ hours: null, utcOffset: 120 }, sast(16, 12))).toBeNull();
    expect(openState({ hours: bar.hours }, sast(16, 12))).toBeNull();
  });
  it('a place open around the clock', () => {
    const always: VenueDetails = { utcOffset: 120, hours: [{ o: [0, 0], c: null }] };
    expect(openState(always, sast(16, 4))).toEqual({ open: true, minsToClose: null, closesAt: null });
    expect(hoursLine(always, sast(16, 4))).toBe('Open 24 hours');
  });
});

describe('plan heads-ups', () => {
  it('warns when the place is closed at the plan time', () => {
    expect(openingCheck(bar, sast(16, 10))).toBe('Closed at that time · opens 16:00');
    expect(openingCheck(bar, sast(19, 10))).toBe('Closed at that time · opens Tue 16:00');
  });
  it('warns when it closes soon after the start', () => {
    expect(openingCheck(bar, sast(15, 22))).toBe('Closes at 23:00, 60 min after the start');
    expect(openingCheck(bar, sast(15, 19))).toBeNull();
  });
  it('says when a place has closed down, and stays quiet without a time or hours', () => {
    expect(openingCheck({ closedDown: true }, sast(15, 19))).toBe('This place has closed down');
    expect(openingCheck(bar, null)).toBeNull();
    expect(openingCheck({ utcOffset: 120 }, sast(15, 19))).toBeNull();
  });
});

describe('venue cards and filters', () => {
  it('hours and price lines', () => {
    expect(hoursLine(bar, sast(15, 18))).toBe('Open · closes 23:00');
    expect(hoursLine(bar, sast(16, 10))).toBe('Closed · opens 16:00');
    expect(priceText(0)).toBe('Free');
    expect(priceText(1)).toBe('Cheap');
    expect(priceText(3)).toBe('Pricey');
    expect(priceText(9)).toBe('Splurge');
    expect(priceText(null)).toBeNull();
  });
  it('filters keep only places Google says match', () => {
    const now = sast(15, 18);
    expect(passesFilters(bar, NO_FILTERS, now)).toBe(true);
    expect(passesFilters(bar, { ...NO_FILTERS, maxPrice: 2, openNow: true, dogs: true }, now)).toBe(true);
    expect(passesFilters(bar, { ...NO_FILTERS, maxPrice: 1 }, now)).toBe(false);
    expect(passesFilters(bar, { ...NO_FILTERS, kids: true }, now)).toBe(false);
    expect(passesFilters(bar, { ...NO_FILTERS, wheelchair: true }, now)).toBe(false);
    expect(passesFilters(bar, { ...NO_FILTERS, openNow: true }, sast(16, 10))).toBe(false);
    expect(filtersOn({ ...NO_FILTERS, maxPrice: 2, kids: true })).toBe(2);
  });
  it('booking: book a table, else website, else call', () => {
    expect(bookingAction(bar)).toEqual({ label: 'Book a table', url: 'https://bar.example' });
    expect(bookingAction({ website: 'https://x.example', reservable: false })).toEqual({ label: 'Website', url: 'https://x.example' });
    expect(bookingAction({ phone: '010 594 5550' })).toEqual({ label: 'Call 010 594 5550', url: 'tel:0105945550' });
    expect(bookingAction({})).toBeNull();
  });
});
