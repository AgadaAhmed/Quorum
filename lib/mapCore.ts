// Map tab — pure helpers (no Firebase, no native modules), unit-tested.
import { distanceKm, type LatLng } from './geo';

/**
 * The fair middle of a group: the geographic centre (average of the points as
 * 3-D unit vectors), which stays right across long distances where a plain
 * lat/lng average drifts. Null for no points.
 */
export function midpoint(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0];
  let x = 0, y = 0, z = 0;
  for (const p of points) {
    const la = (p.lat * Math.PI) / 180;
    const lo = (p.lng * Math.PI) / 180;
    x += Math.cos(la) * Math.cos(lo);
    y += Math.cos(la) * Math.sin(lo);
    z += Math.sin(la);
  }
  x /= points.length; y /= points.length; z /= points.length;
  const lng = Math.atan2(y, x);
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
  return { lat: (lat * 180) / Math.PI, lng: (lng * 180) / Math.PI };
}

/** How far the furthest person has to travel to a spot — "fairness" of a venue. */
export function worstTripKm(spot: LatLng, people: LatLng[]): number {
  return people.reduce((m, p) => Math.max(m, distanceKm(spot, p)), 0);
}

/**
 * Rough door-to-door time. Roads wind (×1.3 on the straight line); walking
 * 4.8 km/h; city driving averages ~28 km/h with lights and parking.
 */
export function travelMinutes(km: number): { walk: number; drive: number } {
  const road = km * 1.3;
  return {
    walk: Math.max(1, Math.round((road / 4.8) * 60)),
    drive: Math.max(1, Math.round((road / 28) * 60) + 3),
  };
}

/** "8 min walk · 4 min drive", or just the drive once walking is silly. */
export function travelLabel(km: number): string {
  const t = travelMinutes(km);
  const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`);
  return t.walk <= 45 ? `${fmt(t.walk)} walk · ${fmt(t.drive)} drive` : `${fmt(t.drive)} drive`;
}

/** A plan's start time from either app (ISO string) or website (Firestore Timestamp). */
export function planStartMs(dateTimestamp: unknown): number | null {
  if (!dateTimestamp) return null;
  if (typeof dateTimestamp === 'string') {
    const t = Date.parse(dateTimestamp);
    return Number.isFinite(t) ? t : null;
  }
  const ts = dateTimestamp as { toMillis?: () => number; seconds?: number };
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return null;
}

/**
 * The date text to show for a plan. `date` is display text saved with the
 * plan, but older edits saved the literal "Invalid Date" (the app's edit
 * screen couldn't read the website's Timestamps) — fall back to the real
 * start time when the text is missing or broken.
 */
export function planDateLabel(date: unknown, dateTimestamp: unknown): string {
  if (typeof date === 'string' && date.trim() && date !== 'Invalid Date') return date;
  const ms = planStartMs(dateTimestamp);
  return ms == null ? '' : new Date(ms).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export type MapPlan = {
  id: string;
  title: string;
  lat: number;
  lng: number;
  votes: number;
  required: number;
  confirmed: boolean;
  startMs: number | null;
  mine: boolean;
  category?: string | null;
};

/** Worth a pin: has coordinates and hasn't ended (6 h grace after its start). */
export function isMappable(p: { lat?: unknown; lng?: unknown; startMs: number | null }, now = Date.now()): boolean {
  if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return false;
  return p.startMs === null || p.startMs > now - 6 * 3600_000;
}

/** "3/5" on the pin; a tick once quorum is reached. */
export function planPinLabel(p: Pick<MapPlan, 'votes' | 'required' | 'confirmed'>): string {
  return p.confirmed || p.votes >= p.required ? '✓' : `${p.votes}/${p.required}`;
}

/** "Tonight 19:30" / "Tomorrow 10:00" / "Sat 14 Oct" / "" for the plan card. */
export function whenLabel(startMs: number | null, now = Date.now()): string {
  if (startMs === null) return '';
  const d = new Date(startMs);
  const today = new Date(now);
  const hhmm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dayDiff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
      - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000,
  );
  if (dayDiff === 0) return `${d.getHours() >= 17 ? 'Tonight' : 'Today'} ${hhmm}`;
  if (dayDiff === 1) return `Tomorrow ${hhmm}`;
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}
