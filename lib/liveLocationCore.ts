// Live location — pure logic (no React, no Firebase), shared by the provider in
// liveLocation.tsx. Mirrors quorum-web's src/lib/liveLocation.tsx so a phone and
// a browser write the same liveLocations/{uid} shape and behave the same.
import { distanceKm, type LatLng } from './geo';

export type FriendLocation = {
  uid: string;
  lat: number;
  lng: number;
  accuracy: number | null; // metres
  speed: number | null; // m/s
  heading: number | null;
  moving: boolean;
  updatedAtMs: number;
};

/** Hide a friend's pin once it is this old (they closed Quorum hours ago). */
export const STALE_AFTER_MS = 12 * 60 * 60 * 1000;
/** Fresher than this reads as "live". */
export const LIVE_WITHIN_MS = 2 * 60 * 1000;
/** ~3 km/h: faster than standing, slower than a stroll. */
export const MOVING_MPS = 0.9;
export const WRITE_EVERY_MS = 15_000;
export const WRITE_EVERY_MOVING_MS = 5_000;
export const WRITE_AFTER_M = 15;
/** While standing still, average fixes from this window (GPS jitter). */
export const STILL_WINDOW_MS = 45_000;

export type Fix = { at: number; lat: number; lng: number; acc: number };

export const isStale = (updatedAtMs: number, now = Date.now()) => now - updatedAtMs >= STALE_AFTER_MS;

export function freshness(ms: number, now = Date.now()) {
  const d = now - ms;
  if (d < LIVE_WITHIN_MS) return 'live';
  const m = Math.round(d / 60000);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

export const kmh = (mps: number | null) => (mps == null ? null : Math.round(mps * 3.6));

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number | null) =>
  deg == null ? null : COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Distance between two fixes, and whether they overlap within their accuracy. */
export function separation(a: LatLng & { accuracy?: number | null }, b: LatLng & { accuracy?: number | null }) {
  const metres = distanceKm(a, b) * 1000;
  const slack = Math.max(15, (a.accuracy ?? 0) + (b.accuracy ?? 0));
  return { metres, together: metres <= slack };
}

/** Accuracy-weighted mean of recent fixes (1/acc²) — steadies a still phone. */
export function steady(fixes: Fix[]): Fix {
  let w = 0, lat = 0, lng = 0, best = Infinity;
  for (const f of fixes) {
    const k = 1 / Math.max(f.acc, 3) ** 2;
    w += k; lat += f.lat * k; lng += f.lng * k;
    best = Math.min(best, f.acc);
  }
  const last = fixes[fixes.length - 1];
  return { at: last.at, lat: lat / w, lng: lng / w, acc: best };
}

export type TrackState = { recent: Fix[]; prev: Fix | null; movingStreak: number };

/** Feed one GPS reading in; get the position to show/share and the next state.
 *  `gpsSpeed` may be null (derived from the last fix, but only when the move is
 *  bigger than the two fixes' uncertainty). Moving needs two fast readings in a
 *  row; while still, recent fixes are averaged. */
export function trackFix(state: TrackState, raw: Fix, gpsSpeed: number | null) {
  let speed = gpsSpeed;
  const prev = state.prev;
  if ((speed == null || Number.isNaN(speed)) && prev && raw.at - prev.at > 1000) {
    const d = distanceKm(prev, raw) * 1000;
    speed = d > (prev.acc + raw.acc) / 2 ? d / ((raw.at - prev.at) / 1000) : 0;
  }
  const movingStreak = speed != null && speed > MOVING_MPS && raw.acc < 80 ? state.movingStreak + 1 : 0;
  const moving = movingStreak >= 2;
  const recent = moving ? [raw] : [...state.recent.filter((f) => raw.at - f.at < STILL_WINDOW_MS), raw];
  const fix = moving ? raw : steady(recent);
  return { fix, moving, speed: speed ?? null, state: { recent, prev: raw, movingStreak } as TrackState };
}

/** Write when: first fix, a much sharper fix, moved 15 m, or the interval passed. */
export function shouldPublish(last: { fix: Fix } | null, fix: Fix, moving: boolean, now: number) {
  if (!last) return true;
  const since = now - last.fix.at;
  const moved = distanceKm(last.fix, fix) * 1000;
  const sharper = fix.acc < last.fix.acc * 0.65 && last.fix.acc - fix.acc > 8;
  return sharper || since >= (moving ? WRITE_EVERY_MOVING_MS : WRITE_EVERY_MS) || moved >= WRITE_AFTER_M;
}

/** Who may read my location: friends (or just the picked ones), never blocked people or me. */
export function viewersFor(me: string, friends: string[], blocked: string[], picked: string[] | null) {
  const block = new Set(blocked);
  const pick = picked ? new Set(picked) : null;
  return friends.filter((f) => f && f !== me && !block.has(f) && (!pick || pick.has(f))).slice(0, 1000);
}
