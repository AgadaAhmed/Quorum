// Lift club: who's driving, seats left, who's with whom, and ride links. Pure
// helpers (same rules as functions/phase4.js); seats are claimed via the server.
import type { PlanMember } from './coordinationCore';

export const MAX_SEATS = 7;
export type Driver = { uid: string; seats: number; from: string; passengers: string[]; left: number };

/** Everyone in the plan offering seats, with their passengers (earliest claim first). */
export function drivers(members: PlanMember[], participants: string[] = []): Driver[] {
  const inPlan = new Set(participants);
  return members
    .filter((m) => inPlan.has(m.uid) && m.ride)
    .map((m) => {
      const passengers = members
        .filter((x) => x.rideWith === m.uid && x.uid !== m.uid && inPlan.has(x.uid))
        .sort((a, b) => (a.rideWithAtMs ?? 0) - (b.rideWithAtMs ?? 0))
        .map((x) => x.uid);
      return { uid: m.uid, seats: m.ride!.seats, from: m.ride!.from, passengers, left: Math.max(0, m.ride!.seats - passengers.length) };
    });
}

/** Am I driving, or riding with someone? */
export function myLift(members: PlanMember[], uid: string) {
  const me = members.find((m) => m.uid === uid);
  return { driving: me?.ride ?? null, ridingWith: me?.ride ? null : me?.rideWith ?? null };
}

type Dest = { name?: string; address?: string; lat?: number; lng?: number };
/** Uber's documented universal link with the venue as the drop-off. */
export function uberLink(d: Dest): string | null {
  if (!Number.isFinite(d.lat) || !Number.isFinite(d.lng)) return null;
  const q = new URLSearchParams({ action: 'setPickup', pickup: 'my_location' });
  q.set('dropoff[latitude]', String(d.lat));
  q.set('dropoff[longitude]', String(d.lng));
  if (d.name) q.set('dropoff[nickname]', d.name);
  if (d.address) q.set('dropoff[formatted_address]', d.address);
  return `https://m.uber.com/ul/?${q.toString()}`;
}
