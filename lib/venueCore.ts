// Venue checks and filters (Phase 5): opening hours in the venue's own time,
// price and access. The server passes Google's details through
// (functions/places.js placeExtras); nothing here is cached, so "open now" is
// always worked out at the moment you look.

/** Weekly hours: day 0 = Sunday, minutes after midnight; no close = open around the clock. */
export type HoursPeriod = { o: [number, number]; c: [number, number] | null };
export type VenueDetails = {
  priceLevel?: number | null;
  hours?: HoursPeriod[] | null;
  utcOffset?: number | null;
  kids?: boolean | null;
  dogs?: boolean | null;
  wheelchair?: boolean | null;
  reservable?: boolean | null;
  website?: string | null;
  phone?: string | null;
  closedDown?: boolean;
};

const DAY = 1440;
const WEEK = 7 * DAY;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const hm = (minute: number) => `${pad(Math.floor((minute % DAY) / 60))}:${pad(minute % 60)}`;

/** Minute of the week (Sunday 00:00 = 0) at `ms`, in the venue's own time. */
function minuteOfWeek(ms: number, offsetMin: number) {
  const d = new Date(ms + offsetMin * 60_000);
  return d.getUTCDay() * DAY + d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Opening periods as [start, end) minutes of the week; a period may run past Saturday night. */
function spans(hours: HoursPeriod[]): [number, number][] {
  return hours.map(({ o, c }) => {
    const start = o[0] * DAY + o[1];
    if (!c) return [start, start + WEEK];
    let end = c[0] * DAY + c[1];
    if (end <= start) end += WEEK;
    return [start, end];
  });
}

export type OpenState =
  | { open: true; minsToClose: number | null; closesAt: number | null }
  | { open: false; minsToOpen: number; opensAt: number };

/** Open at `ms`, and for how long (or when it opens). Null when the hours aren't known. */
export function openState(v: VenueDetails | null | undefined, ms: number): OpenState | null {
  if (!v?.hours?.length || v.utcOffset == null) return null;
  const m = minuteOfWeek(ms, v.utcOffset);
  const sp = spans(v.hours);
  for (const [s, e] of sp) {
    for (const k of [m, m + WEEK]) {
      if (k >= s && k < e) {
        if (e - s >= WEEK) return { open: true, minsToClose: null, closesAt: null };
        return { open: true, minsToClose: e - k, closesAt: e % WEEK };
      }
    }
  }
  let best = Infinity;
  let at = 0;
  for (const [s] of sp) {
    const d = (((s % WEEK) - m) % WEEK + WEEK) % WEEK;
    if (d < best) {
      best = d;
      at = s % WEEK;
    }
  }
  return { open: false, minsToOpen: best, opensAt: at };
}

/** "12:00" when it's later the same day, else "Sat 12:00". */
function opensText(st: { minsToOpen: number; opensAt: number }, ms: number, offset: number) {
  const sameDay = (minuteOfWeek(ms, offset) % DAY) + st.minsToOpen < DAY;
  return sameDay ? hm(st.opensAt) : `${DAYS[Math.floor(st.opensAt / DAY) % 7]} ${hm(st.opensAt)}`;
}

/** Heads-up for a plan at `startMs`: closed then, closing soon after, or closed down. */
export function openingCheck(v: VenueDetails | null | undefined, startMs: number | null): string | null {
  if (!v) return null;
  if (v.closedDown) return 'This place has closed down';
  if (startMs == null) return null;
  const st = openState(v, startMs);
  if (!st) return null;
  if (!st.open) return `Closed at that time · opens ${opensText(st, startMs, v.utcOffset!)}`;
  if (st.minsToClose != null && st.minsToClose <= 90) {
    return `Closes at ${hm(st.closesAt!)}, ${st.minsToClose} min after the start`;
  }
  return null;
}

/** For venue cards: "Open · closes 22:00", "Open 24 hours", "Closed · opens Sat 12:00". */
export function hoursLine(v: VenueDetails | null | undefined, now = Date.now()): string | null {
  const st = openState(v, now);
  if (!st) return null;
  if (st.open) return st.closesAt == null ? 'Open 24 hours' : `Open · closes ${hm(st.closesAt)}`;
  return `Closed · opens ${opensText(st, now, v!.utcOffset!)}`;
}

/** Google's price levels 1–4 in words (the map's Price filter uses the same). */
export const PRICE_WORDS = ['Cheap', 'Moderate', 'Pricey', 'Splurge'] as const;

/** A place's price in words ("Free", "Cheap" … "Splurge"), or null. */
export function priceText(level: number | null | undefined): string | null {
  if (level == null || level < 0) return null;
  return level === 0 ? 'Free' : PRICE_WORDS[Math.min(4, level) - 1];
}

export type VenueFilters = { maxPrice: number | null; openNow: boolean; kids: boolean; dogs: boolean; wheelchair: boolean };
export const NO_FILTERS: VenueFilters = { maxPrice: null, openNow: false, kids: false, dogs: false, wheelchair: false };

/** Does a place pass the filters? Places Google says nothing about don't pass a filter that's on. */
export function passesFilters(v: VenueDetails, f: VenueFilters, now = Date.now()): boolean {
  if (f.maxPrice != null && !(v.priceLevel != null && v.priceLevel <= f.maxPrice)) return false;
  if (f.openNow && openState(v, now)?.open !== true) return false;
  if (f.kids && v.kids !== true) return false;
  if (f.dogs && v.dogs !== true) return false;
  if (f.wheelchair && v.wheelchair !== true) return false;
  return true;
}

export const filtersOn = (f: VenueFilters) =>
  (f.maxPrice != null ? 1 : 0) + (f.openNow ? 1 : 0) + (f.kids ? 1 : 0) + (f.dogs ? 1 : 0) + (f.wheelchair ? 1 : 0);

/** Book a table (bookable + website), the website, or a phone number, in that order. */
export function bookingAction(v: VenueDetails | null | undefined): { label: string; url: string } | null {
  if (!v) return null;
  if (v.website && v.reservable) return { label: 'Book a table', url: v.website };
  if (v.website) return { label: 'Website', url: v.website };
  if (v.phone) return { label: `Call ${v.phone}`, url: `tel:${v.phone.replace(/[^\d+]/g, '')}` };
  return null;
}
