// Client-side Places helpers. Pure logic only in this file's top section;
// the network wrapper (searchPlaces / placePhotoUrl) follows below.

import type { VenueDetails } from './venueCore';
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import type { LatLng } from './geo';

export interface PlaceReview {
  author: string;
  rating: number | null;
  text: string;
  relativeTime: string;
}

/** Price, hours, access and booking come from lib/venueCore's VenueDetails (Phase 5). */
export interface Place extends VenueDetails {
  placeId: string;
  name: string;
  address: string;
  area?: string;         // suburb, from Google's address components (region tags)
  city?: string;
  region?: string;
  lat: number;
  lng: number;
  category: string;      // mapped app category ('' if none)
  rating?: number;
  userRatingCount?: number; // how many Google ratings back the score
  reviews?: PlaceReview[];  // up to 3 recent reviews from Google
  photoRef?: string;     // Google photo resource name, resolved via the proxy
  thumbUrl?: string;     // small ready-to-use photo (search-as-you-type results only)
  featured?: boolean;    // Feature B hook — always false in Plan A
  source: 'google';
}

export const TIME_TITLE_PARTS = ['Morning', 'Afternoon', 'Evening', 'Night'] as const;
export type TitlePart = (typeof TIME_TITLE_PARTS)[number];

/** Bucket an hour-of-day into a greeting part. 5-12 Morning, 12-17 Afternoon,
 *  17-21 Evening, 21-5 Night. */
export function titlePartForDate(when: Date): TitlePart {
  const h = when.getHours();
  if (h >= 5 && h < 12) return 'Morning';
  if (h >= 12 && h < 17) return 'Afternoon';
  if (h >= 17 && h < 21) return 'Evening';
  return 'Night';
}

export function titleForTime(venueName: string, when: Date): string {
  return `${titlePartForDate(when)} at ${venueName}`;
}

/** Map Google Places (New) type strings to Quorum's plan categories.
 *  Returns '' when nothing matches (plan category then left blank). */
const GAMES = ['video_arcade', 'amusement_center', 'bowling_alley', 'go_karting_venue', 'miniature_golf_course',
  'indoor_golf_course', 'paintball_center', 'adventure_sports_center', 'indoor_playground', 'ice_skating_rink'];
export function mapGoogleTypesToCategory(types: string[] = []): string {
  const t = new Set(types || []);
  const any = (list: string[]) => list.some((x) => t.has(x));
  if (t.has('movie_theater')) return 'Movies';
  if (any(GAMES)) return 'Gaming';
  if (any(['live_music_venue', 'concert_hall', 'philharmonic_hall', 'opera_house'])) return 'Music';
  if (any(['bar', 'night_club', 'pub', 'karaoke', 'comedy_club', 'wine_bar', 'cocktail_bar'])) return 'Party';
  if (t.has('restaurant') || t.has('cafe') || t.has('bakery') || t.has('meal_takeaway') || t.has('food')) return 'Food';
  if (t.has('gym') || t.has('stadium') || t.has('sports_complex')) return 'Sports';
  if (any(['art_gallery', 'museum', 'performing_arts_theater'])) return 'Art';
  if (t.has('library') || t.has('university') || t.has('book_store')) return 'Study';
  if (any(['tourist_attraction', 'park', 'zoo', 'aquarium', 'amusement_park', 'water_park', 'lodging'])) return 'Travel';
  return '';
}

export type { LatLng } from './geo';

// Session cache of venue searches, keyed by rounded location + category (the
// same ~110m granularity the server cache uses). Re-opening the Places tab, the
// map, or the Discover carousel at the same spot then skips the function
// round-trip (and its cold start) entirely. Empty/failed results aren't cached.
const searchCache = new Map<string, Promise<Place[]>>();

/** Proxy row → Place (adds the app `category`). */
function toPlace(p: any): Place {
  return {
    placeId: p.placeId,
    name: p.name,
    address: p.address || '',
    area: p.area || undefined,
    city: p.city || undefined,
    region: p.region || undefined,
    lat: p.lat,
    lng: p.lng,
    category: p.category || mapGoogleTypesToCategory(p.types || []),
    rating: typeof p.rating === 'number' ? p.rating : undefined,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
    reviews: Array.isArray(p.reviews) ? (p.reviews as PlaceReview[]) : undefined,
    photoRef: p.photoRef || undefined,
    thumbUrl: p.thumbUrl || undefined,
    featured: !!p.featured,
    source: 'google' as const,
    priceLevel: typeof p.priceLevel === 'number' ? p.priceLevel : null,
    hours: Array.isArray(p.hours) ? p.hours : null,
    utcOffset: typeof p.utcOffset === 'number' ? p.utcOffset : null,
    kids: typeof p.kids === 'boolean' ? p.kids : null,
    dogs: typeof p.dogs === 'boolean' ? p.dogs : null,
    wheelchair: typeof p.wheelchair === 'boolean' ? p.wheelchair : null,
    reservable: typeof p.reservable === 'boolean' ? p.reservable : null,
    website: typeof p.website === 'string' ? p.website : null,
    phone: typeof p.phone === 'string' ? p.phone : null,
    closedDown: p.closedDown === true,
  };
}

// Every place loaded this session, so typing in search matches them instantly
// while the server query is in flight (same as the website).
const seen = new Map<string, Place>();
function remember(rows: Place[]) {
  for (const r of rows) seen.set(r.placeId, { ...seen.get(r.placeId), ...r });
}
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Instant matches from places already loaded (name first, then region/address). */
export function localMatches(q: string, limit = 5): Place[] {
  const t = norm(q.trim());
  if (t.length < 2) return [];
  const scored: [number, Place][] = [];
  for (const p of seen.values()) {
    const name = norm(p.name);
    const where = norm(`${p.region ?? ''} ${p.address}`);
    const score = name.startsWith(t) ? 3 : name.split(/\s+/).some((w) => w.startsWith(t)) ? 2 : name.includes(t) ? 1 : where.includes(t) ? 0.5 : 0;
    if (score) scored.push([score, p]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, p]) => p);
}

const queryCache = new Map<string, Promise<Place[]>>();
/** Search places by name (server-indexed text search, with thumbnails). Never throws. */
export function queryPlaces(center: LatLng, q: string): Promise<Place[]> {
  const t = q.toLowerCase().replace(/\s+/g, ' ').trim();
  if (t.length < 2) return Promise.resolve([]);
  const r = (n: number) => Math.round(n * 100) / 100;
  const key = `${r(center.lat)},${r(center.lng)},${t}`;
  const hit = queryCache.get(key);
  if (hit) return hit;
  const pending = (async () => {
    try {
      const res: any = await httpsCallable(functions, 'placesQuery')({ lat: center.lat, lng: center.lng, q: t });
      const rows: Place[] = ((res?.data?.places) || []).map(toPlace);
      remember(rows);
      return rows;
    } catch {
      return [] as Place[];
    }
  })();
  queryCache.set(key, pending);
  pending.then((rows) => { if (!rows.length) queryCache.delete(key); });
  return pending;
}

export { distanceKm } from './geo';

/** Search venues near a point via the Cloud Function proxy. Maps raw proxy rows
 *  into Place objects (adds the app `category`). Never throws to the UI — returns
 *  [] on failure so the screen can show an empty state. Memoized per session. */
export function searchPlaces(center: LatLng, category = ''): Promise<Place[]> {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const key = `${r(center.lat)},${r(center.lng)},${category}`;
  const cached = searchCache.get(key);
  if (cached) return cached;

  const pending = (async () => {
    try {
      const call = httpsCallable(functions, 'placesSearch');
      const res: any = await call({ lat: center.lat, lng: center.lng, category });
      const rows: Place[] = ((res?.data?.places) || []).map(toPlace);
      remember(rows);
      return rows;
    } catch (e) {
      console.warn('searchPlaces failed', e);
      return [];
    }
  })();

  searchCache.set(key, pending);
  // Don't keep empty/failed results cached — allow a later retry to refetch.
  pending
    .then((rows) => {
      if (!rows.length) searchCache.delete(key);
    })
    .catch(() => searchCache.delete(key));
  return pending;
}

// Session cache of resolved photo URLs (keyed by ref+width). Every PlaceCard /
// PlanCover / place message resolves its photo on mount; without this the same
// venue re-hits the placePhoto function (a full round-trip, cold-start-prone)
// each time it scrolls into view or a screen is revisited. Caching the promise
// also de-dupes concurrent resolves of the same photo.
const photoUrlCache = new Map<string, Promise<string | null>>();

/** Resolve a Google photo resource name to a displayable URL via the proxy.
 *  Memoized per session; failed resolves are dropped so a later mount can retry. */
export function placePhotoUrl(photoRef: string, maxWidthPx = 600): Promise<string | null> {
  const key = `${photoRef}@${maxWidthPx}`;
  const cached = photoUrlCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    try {
      const call = httpsCallable(functions, 'placePhoto');
      const res: any = await call({ photoRef, maxWidthPx });
      return res?.data?.url || null;
    } catch {
      return null;
    }
  })();
  photoUrlCache.set(key, pending);
  pending
    .then((url) => {
      if (url == null) photoUrlCache.delete(key);
    })
    .catch(() => photoUrlCache.delete(key));
  return pending;
}
