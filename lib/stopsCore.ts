// A night out with stops (Phase 5): plan.stops (2–6, in order) + plan.currentStop.
// The host edits them; the server tells everyone going when the host moves on.

export type Stop = { name: string; lat: number; lng: number; placeId?: string | null; at?: string | null };

export const MAX_STOPS = 6;

/** The plan's stops, if it's a night out (2 or more), cleaned up. */
export function stopsOf(plan: any): Stop[] {
  const raw = Array.isArray(plan?.stops) ? plan.stops : [];
  const ok = raw.filter((s: any) => s && typeof s.name === 'string' && Number.isFinite(s.lat) && Number.isFinite(s.lng));
  return ok.length >= 2 ? ok.slice(0, MAX_STOPS) : [];
}

export const currentStopOf = (plan: any, stops: Stop[]) => {
  const i = Number.isInteger(plan?.currentStop) ? plan.currentStop : 0;
  return Math.min(Math.max(i, 0), Math.max(stops.length - 1, 0));
};

/** A stop from a picked place. */
export const stopFrom = (p: { name: string; lat: number; lng: number; placeId?: string | null }): Stop => ({
  name: String(p.name || 'Stop').slice(0, 80),
  lat: p.lat,
  lng: p.lng,
  placeId: p.placeId && !p.placeId.startsWith('pin') ? p.placeId : null,
  at: null,
});

/**
 * Add a stop. A plan without stops yet starts with its own place as stop 1
 * (when it has one), so "add a stop" turns it into a night out.
 */
export function withStop(current: Stop[], next: Stop, planPlace?: { name?: string; lat?: number; lng?: number; placeId?: string | null } | null): Stop[] {
  const base = current.length
    ? current
    : planPlace && planPlace.name && Number.isFinite(planPlace.lat) && Number.isFinite(planPlace.lng)
      ? [stopFrom({ name: planPlace.name, lat: planPlace.lat!, lng: planPlace.lng!, placeId: planPlace.placeId })]
      : [];
  return [...base, next].slice(0, MAX_STOPS);
}

/** Without stop i; one left isn't a night out, so that clears them. */
export function withoutStop(stops: Stop[], i: number): Stop[] {
  const left = stops.filter((_, j) => j !== i);
  return left.length >= 2 ? left : [];
}

/** The whole route in Google Maps (walking when the stops are close together). */
export function routeUrl(stops: Stop[], walking: boolean): string | null {
  if (stops.length < 2) return null;
  const at = (s: Stop) => `${s.lat},${s.lng}`;
  const q = new URLSearchParams({
    api: '1',
    origin: at(stops[0]),
    destination: at(stops[stops.length - 1]),
    travelmode: walking ? 'walking' : 'driving',
  });
  const mid = stops.slice(1, -1).map(at).join('|');
  return `https://www.google.com/maps/dir/?${q.toString()}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ''}`;
}

/** Close enough to walk: every hop under 1.5 km. */
export function walkable(stops: Stop[]): boolean {
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    const km = 111 * Math.hypot(b.lat - a.lat, (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)));
    if (km > 1.5) return false;
  }
  return true;
}

/** "19:30" for a stop's time, or null. */
export function stopTime(at: string | null | undefined): string | null {
  const ms = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
