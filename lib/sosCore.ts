// SOS — pure helpers (no Firebase, no native modules) so they're unit-tested.
// Design: docs/superpowers/specs/2026-10-11-sos-contacts-design.md

export const MAX_SOS_CONTACTS = 3;
/** How long the SOS button must be held. Letting go earlier cancels. */
export const HOLD_TO_SOS_MS = 10_000;
/** How long "I'm safe" must be held, so an alert isn't ended by a stray tap. */
export const HOLD_TO_END_MS = 2_000;
/** Live location cadence while an alert is active. */
export const SOS_LOCATION_INTERVAL_MS = 5_000;
/** An alert nobody ended stops showing after this (phone died, app removed…). */
export const SOS_ALERT_TTL_MS = 24 * 60 * 60 * 1000;
/** Long buzz pattern for an incoming alert (in-app and the Android channel). */
export const SOS_VIBRATION = [0, 1000, 500, 1000, 500, 1000, 500, 1000];

/** One-tap emergency numbers shown on the SOS screens (South Africa). */
export const EMERGENCY_NUMBERS = [
  { number: '112', label: 'Emergency', hint: 'Any mobile network' },
  { number: '10111', label: 'Police', hint: 'SAPS' },
] as const;

export type SosLinkStatus = 'pending' | 'accepted' | 'declined';
export type SosLink = {
  id: string;
  ownerId: string;
  contactId: string;
  ownerName?: string;
  contactName?: string;
  status: SosLinkStatus;
};

export type SosAck = 'seen' | 'coming';
export type SosAlert = {
  id: string;
  ownerId: string;
  ownerName?: string;
  contacts: string[];
  status: 'active' | 'resolved';
  startedAtMs: number | null;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  updatedAtMs: number | null;
  acks: Record<string, SosAck>;
};

export const sosLinkId = (ownerId: string, contactId: string) => `${ownerId}__${contactId}`;

/** Your accepted contacts' uids, at most three — who an SOS goes to. */
export function acceptedContacts(links: SosLink[], ownerId: string): string[] {
  return links
    .filter((l) => l.ownerId === ownerId && l.status === 'accepted')
    .map((l) => l.contactId)
    .slice(0, MAX_SOS_CONTACTS);
}

/** Room for another ask: accepted + pending under the cap (declined don't count). */
export function canAddContact(links: SosLink[], ownerId: string): boolean {
  const live = links.filter((l) => l.ownerId === ownerId && l.status !== 'declined');
  return live.length < MAX_SOS_CONTACTS;
}

/** Still worth showing: active and not abandoned for a day. */
export function isLiveAlert(a: Pick<SosAlert, 'status' | 'startedAtMs'>, now = Date.now()): boolean {
  if (a.status !== 'active') return false;
  return a.startedAtMs === null || now - a.startedAtMs < SOS_ALERT_TTL_MS;
}

/** "just now" / "12s ago" / "4 min ago" / "2 h ago" for the live pin. */
export function agoLabel(ms: number | null, now = Date.now()): string {
  if (ms === null) return 'waiting for location';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** The location is fresh enough to trust (two missed updates = stale). */
export function isFresh(updatedAtMs: number | null, now = Date.now()): boolean {
  return updatedAtMs !== null && now - updatedAtMs <= SOS_LOCATION_INTERVAL_MS * 3;
}

/** Whole seconds left on a hold, for the "Hold 7…" countdown. */
export function holdSecondsLeft(elapsedMs: number, totalMs = HOLD_TO_SOS_MS): number {
  return Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));
}
