// In, out or waiting: who's said yes (votes), who can't make it (declines),
// and everyone in the plan who hasn't answered. Pure — no Firebase.
import { isTimeUnlocked } from './coordinationCore';
import { planStartMs } from './mapCore';
import { isPastPlan } from './planExpiry';

export type Rsvp = 'in' | 'out' | 'waiting';
export type RsvpChoice = 'in' | 'out';
export type ListOp = 'add' | 'remove';
export type RsvpOps = { votes?: ListOp; declines?: ListOp };

export type RsvpPlan = {
  votes?: string[] | null;
  declines?: string[] | null;
  participants?: string[] | null;
  requiredVotes?: number | null;
};

export function rsvpOf(plan: RsvpPlan, uid: string): Rsvp {
  if (plan.votes?.includes(uid)) return 'in';
  if (plan.declines?.includes(uid)) return 'out';
  return 'waiting';
}

export function rsvpCounts(plan: RsvpPlan) {
  const votes = plan.votes ?? [];
  const declines = plan.declines ?? [];
  const required = plan.requiredVotes || 3;
  const waiting = (plan.participants ?? []).filter((p) => !votes.includes(p) && !declines.includes(p)).length;
  return { in: votes.length, out: declines.length, waiting, required, needed: Math.max(0, required - votes.length) };
}

/** What to do to each list when `current` taps `choice` (tapping your current choice clears it). */
export function rsvpOps(current: Rsvp, choice: RsvpChoice): RsvpOps {
  if (current === choice) return choice === 'in' ? { votes: 'remove' } : { declines: 'remove' };
  if (choice === 'in') return current === 'out' ? { votes: 'add', declines: 'remove' } : { votes: 'add' };
  return current === 'in' ? { votes: 'remove', declines: 'add' } : { declines: 'add' };
}

type DeckPlan = RsvpPlan & {
  id: string;
  status?: string;
  archivedBy?: string[];
  dateTimestamp?: unknown;
  startAt?: unknown;
  createdAt?: unknown;
  timeOptions?: unknown[] | null;
  lockedOptionId?: string | null;
};

/** Plans waiting on your answer, soonest first (undated last), at most 3. */
export function awaitingMe<T extends DeckPlan>(plans: T[], uid: string, now: number = Date.now()): T[] {
  return plans
    .filter((p) => p.participants?.includes(uid)
      && rsvpOf(p, uid) === 'waiting'
      && p.status !== 'cancelled'
      && !p.archivedBy?.includes(uid)
      && !isTimeUnlocked(p as any)
      && !isPastPlan(p as any, now))
    .sort((a, b) => (planStartMs(a.dateTimestamp) ?? Infinity) - (planStartMs(b.dateTimestamp) ?? Infinity))
    .slice(0, 3);
}
