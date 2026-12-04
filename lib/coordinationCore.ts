// Plan coordination — find a time, waitlist, +1s, nudges, "on my way",
// calendar. Pure helpers (no Firebase, no native modules), unit-tested.
// The server makes the shared decisions (functions/coordination.js); these
// only shape what the plan screens show and validate what they send.
import { distanceKm, type LatLng } from './geo';
import { planStartMs } from './mapCore';

export type TravelMode = 'drive' | 'walk' | 'transit';
export const TRAVEL_MODES: { key: TravelMode; label: string; icon: 'car-outline' | 'walk-outline' | 'bus-outline' }[] = [
  { key: 'drive', label: 'Drive', icon: 'car-outline' },
  { key: 'walk', label: 'Walk', icon: 'walk-outline' },
  { key: 'transit', label: 'Transit', icon: 'bus-outline' },
];

export type TimeOption = { id: string; start: string; count?: number };
export type Trip = {
  mode: TravelMode;
  lat: number;
  lng: number;
  etaMinutes: number | null;
  arrived: boolean;
  startedAtMs: number | null;
  updatedAtMs: number | null;
};
/** One person's record in a plan (plans/{planId}/members/{uid}). */
export type PlanMember = {
  uid: string;
  availability: string[];
  plusOnes: number;
  onMyWay: Trip | null;
  /** "Did it happen?" — true / false once they've answered. */
  happened?: boolean | null;
  /** Chip in: they say they've paid. */
  paid?: boolean;
  /** Pick a place together: their yes/no per shortlisted place. */
  swipes?: Record<string, boolean>;
  /** Lift club: the seats they offer (they're driving)… */
  ride?: { seats: number; from: string } | null;
  /** …or whose car they have a seat in (set by the server). */
  rideWith?: string | null;
  rideWithAtMs?: number | null;
};

/** The plan fields these helpers read (app and website plans share them). */
export type CoordinationPlan = {
  id?: string;
  title?: string;
  description?: string;
  location?: string;
  status?: string;
  participants?: string[];
  votes?: string[];
  waitlist?: string[];
  maxParticipants?: number | null;
  timeOptions?: TimeOption[] | null;
  lockedOptionId?: string | null;
  dateTimestamp?: unknown;
  place?: { lat?: number; lng?: number; name?: string; address?: string; photoRef?: string | null } | null;
  lat?: number | null;
  lng?: number | null;
};

export const MIN_TIME_OPTIONS = 2;
export const MAX_TIME_OPTIONS = 5;
export const MAX_PLUS_ONES = 5;
/** Within 100 m of the venue counts as arrived. */
export const ARRIVED_KM = 0.1;
const HOUR = 3600_000;
/** "On my way" shows from 3 hours before a plan until 3 hours after it starts. */
export const ON_MY_WAY_FROM_MS = 3 * HOUR;
export const TRIP_MAX_AFTER_START_MS = 3 * HOUR;
/** What a find-a-time plan's `date` says until a time locks (older apps show it as the date). */
export const FINDING_A_TIME = 'Finding a time';
export const DEFAULT_TIME_ZONE = 'Africa/Johannesburg';

// ── Find a time ──────────────────────────────────────────────────────────────

export const isFindATime = (plan: CoordinationPlan | null | undefined) =>
  Array.isArray(plan?.timeOptions) && plan!.timeOptions!.length >= MIN_TIME_OPTIONS;
export const isTimeUnlocked = (plan: CoordinationPlan | null | undefined) => isFindATime(plan) && !plan!.lockedOptionId;

export function newOptionId(): string {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

/** "Sat 17 Oct · 19:00" in the phone's time zone. */
export function optionLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Time to be confirmed';
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day} · ${time}`;
}

/** Why the host's picked times can't be used yet, or null when they're fine. */
export function validateTimeOptions(starts: (Date | null)[], now = Date.now()): string | null {
  const times = starts.filter((d): d is Date => !!d && !Number.isNaN(d.getTime()));
  if (times.length < starts.length) return 'Pick a date and time for every option';
  if (times.length < MIN_TIME_OPTIONS) return 'Add at least 2 times';
  if (times.length > MAX_TIME_OPTIONS) return 'Up to 5 times';
  if (times.some((d) => d.getTime() <= now)) return 'Times must be in the future';
  if (new Set(times.map((d) => Math.floor(d.getTime() / 60000))).size < times.length) {
    return 'Two options have the same time';
  }
  return null;
}

/** Options to store on a new plan: earliest first, fresh ids, nobody yet. */
export function buildTimeOptions(starts: Date[]): TimeOption[] {
  return [...starts]
    .sort((a, b) => a.getTime() - b.getTime())
    .map((d) => ({ id: newOptionId(), start: d.toISOString(), count: 0 }));
}

/** The option most people can make, earliest on ties; null until someone ticks one. */
export function leadingOptionId(options: TimeOption[] | null | undefined, now = Date.now()): string | null {
  const live = (options || []).filter((o) => (o.count || 0) > 0 && (planStartMs(o.start) ?? 0) > now);
  live.sort((a, b) => (b.count || 0) - (a.count || 0) || (planStartMs(a.start) ?? 0) - (planStartMs(b.start) ?? 0));
  return live[0]?.id ?? null;
}

export function lockedOption(plan: CoordinationPlan): TimeOption | null {
  return (plan.timeOptions || []).find((o) => o.id === plan.lockedOptionId) ?? null;
}

// ── Capacity, waitlist, guests ──────────────────────────────────────────────

export function waitlistPosition(plan: CoordinationPlan, uid: string): number | null {
  const i = (plan.waitlist || []).indexOf(uid);
  return i < 0 ? null : i + 1;
}

export function isFull(plan: CoordinationPlan): boolean {
  const max = Number(plan.maxParticipants) || 0;
  return !!max && (plan.participants?.length || 0) >= max;
}

/** Joining now would queue: the plan is full, or people are already waiting. */
export const joinWouldQueue = (plan: CoordinationPlan) => isFull(plan) || (plan.waitlist?.length || 0) > 0;

export const clampPlusOnes = (n: unknown) => Math.max(0, Math.min(MAX_PLUS_ONES, Math.floor(Number(n)) || 0));

/** Guests (+1s) brought by people still in the plan — a headcount note only. */
export function guestCount(members: PlanMember[], participants: string[] = []): number {
  const inPlan = new Set(participants);
  return members.reduce((n, m) => n + (inPlan.has(m.uid) ? clampPlusOnes(m.plusOnes) : 0), 0);
}

// ── Nudges ──────────────────────────────────────────────────────────────────

/** Said yes — or, before a find-a-time plan locks, ticked any time. */
export function hasResponded(plan: CoordinationPlan, members: PlanMember[], uid: string): boolean {
  if (isTimeUnlocked(plan)) {
    return (members.find((m) => m.uid === uid)?.availability.length ?? 0) > 0;
  }
  return (plan.votes || []).includes(uid);
}

/** Show a nudge bell next to `them`? (The server enforces the once-a-day limit.) */
export function canNudge(
  plan: CoordinationPlan, members: PlanMember[], me: string, them: string, nudged: Set<string>,
): boolean {
  if (plan.status !== 'pending' || !me || me === them || nudged.has(them)) return false;
  const p = plan.participants || [];
  if (!p.includes(me) || !p.includes(them)) return false;
  return !hasResponded(plan, members, them);
}

// ── On my way ───────────────────────────────────────────────────────────────

/**
 * Free door-to-door estimate. Roads wind (×1.3 on the straight line); walking
 * 4.8 km/h; driving ~28 km/h plus 3 min parking; transit ~18 km/h plus 8 min
 * waiting.
 */
export function etaMinutes(km: number, mode: TravelMode): number {
  const road = Math.max(0, km) * 1.3;
  const mins = mode === 'walk'
    ? (road / 4.8) * 60
    : mode === 'transit'
      ? (road / 18) * 60 + 8
      : (road / 28) * 60 + 3;
  return Math.max(1, Math.round(mins));
}

export const hasArrived = (km: number) => km <= ARRIVED_KM;
export const tripOver = (planStart: number | null, now = Date.now()) =>
  planStart != null && now > planStart + TRIP_MAX_AFTER_START_MS;

/** The venue's coordinates: the picked place, else the geocoded location. */
export function venueOf(plan: CoordinationPlan): LatLng | null {
  const p = plan.place;
  if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) return { lat: p.lat as number, lng: p.lng as number };
  if (Number.isFinite(plan.lat) && Number.isFinite(plan.lng)) return { lat: plan.lat as number, lng: plan.lng as number };
  return null;
}

/** Offered to people in a confirmed plan with a venue, from 3 h before it starts to 3 h after. */
export function onMyWayAvailable(plan: CoordinationPlan, uid: string, now = Date.now()): boolean {
  if (plan.status !== 'confirmed' || !(plan.participants || []).includes(uid)) return false;
  const start = planStartMs(plan.dateTimestamp);
  if (start == null || !venueOf(plan)) return false;
  return now >= start - ON_MY_WAY_FROM_MS && now <= start + TRIP_MAX_AFTER_START_MS;
}

/** Distance and ETA from a position to the venue. */
export function tripFix(from: LatLng, venue: LatLng, mode: TravelMode): { km: number; etaMinutes: number; arrived: boolean } {
  const km = distanceKm(from, venue);
  const arrived = hasArrived(km);
  return { km, arrived, etaMinutes: arrived ? 0 : etaMinutes(km, mode) };
}

export function tripLabel(t: Trip): string {
  if (t.arrived) return 'arrived';
  if (t.etaMinutes != null) return `about ${t.etaMinutes} min`;
  return 'on the way';
}

// ── Member records from Firestore ───────────────────────────────────────────

const MODES = new Set<TravelMode>(['drive', 'walk', 'transit']);

function tripFrom(raw: any): Trip | null {
  if (!raw || typeof raw !== 'object' || !MODES.has(raw.mode)) return null;
  if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) return null;
  return {
    mode: raw.mode,
    lat: raw.lat,
    lng: raw.lng,
    etaMinutes: Number.isFinite(raw.etaMinutes) ? raw.etaMinutes : null,
    arrived: raw.arrived === true,
    startedAtMs: planStartMs(raw.startedAt),
    updatedAtMs: planStartMs(raw.updatedAt),
  };
}

/** Swipes as stored: placeId → true/false (anything else dropped). */
function swipesFrom(v: unknown): Record<string, boolean> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === 'boolean')) as Record<string, boolean>;
}

/** A driver's offer as stored (1–7 seats), or null. */
function rideFrom(v: any): { seats: number; from: string } | null {
  if (!v || typeof v !== 'object' || !Number.isInteger(v.seats) || v.seats < 1) return null;
  return { seats: Math.min(7, v.seats), from: typeof v.from === 'string' ? v.from.slice(0, 60) : '' };
}

export function membersFromDocs(docs: { id: string; data: any }[]): PlanMember[] {
  return docs.map(({ id, data }) => ({
    uid: id,
    availability: Array.isArray(data?.availability) ? data.availability.filter((x: unknown) => typeof x === 'string') : [],
    plusOnes: clampPlusOnes(data?.plusOnes),
    onMyWay: tripFrom(data?.onMyWay),
    happened: data?.happened === true ? true : data?.happened === false ? false : null,
    paid: data?.paid === true,
    swipes: swipesFrom(data?.swipes),
    ride: rideFrom(data?.ride),
    rideWith: typeof data?.rideWith === 'string' && data.rideWith ? data.rideWith : null,
    rideWithAtMs: planStartMs(data?.rideWithAt) ?? null,
  }));
}

// ── Misc ────────────────────────────────────────────────────────────────────

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The plan on the website — works for anyone, app or not. */
export const planLink = (id: string) => `https://quorums.co.za/app/event/${id}`;

/** A calendar entry for the plan: 2 hours long, venue address, a link back. Null without a time. */
export function calendarDetails(plan: CoordinationPlan, link: string) {
  const start = planStartMs(plan.dateTimestamp);
  if (start == null) return null;
  const p = plan.place;
  const location = p?.address ? `${p.name ? `${p.name}, ` : ''}${p.address}` : plan.location || '';
  const notes = [plan.description?.trim(), `Plan on Quorum: ${link}`].filter(Boolean).join('\n\n');
  return {
    title: plan.title || 'Quorum plan',
    startDate: new Date(start),
    endDate: new Date(start + 2 * HOUR),
    location,
    notes,
  };
}
