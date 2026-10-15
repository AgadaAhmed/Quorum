// Pick a place together: the host's shortlist, everyone's swipes, the match.
// Pure helpers (same rules as functions/phase4.js); the server decides the match.
import type { PlanMember } from './coordinationCore';

export type PickOption = {
  placeId: string; name: string; address?: string; lat: number; lng: number;
  rating?: number | null; userRatingCount?: number | null; photoRef?: string | null; category?: string;
};
export type PickPlace = { options: PickOption[]; startedBy?: string };
export type PickMatch = { placeId: string; yes: number };
type PickPlan = { participants?: string[]; requiredVotes?: number; pickPlace?: PickPlace | null; pickPlaceMatch?: PickMatch | null };

export const PICK_MAX = 10;

/** Yeses a place needs: the plan's quorum, capped at the people in it (you alone: 1). */
export function pickNeeded(plan: PickPlan): number {
  const people = new Set(plan.participants || []).size;
  if (people <= 1) return 1;
  return Math.max(2, Math.min(Number(plan.requiredVotes) || 2, people));
}

/** Yes counts per place and how many people in the plan have swiped at all. */
export function pickTally(options: PickOption[], members: PlanMember[], participants: string[] = []) {
  const inPlan = new Set(participants);
  const counts: Record<string, number> = Object.fromEntries(options.map((o) => [o.placeId, 0]));
  let swiped = 0;
  for (const m of members) {
    if (!inPlan.has(m.uid) || !m.swipes) continue;
    let any = false;
    for (const o of options) {
      if (m.swipes[o.placeId] === true) counts[o.placeId] += 1;
      if (o.placeId in m.swipes) any = true;
    }
    if (any) swiped += 1;
  }
  return { counts, swiped };
}

/** The places I haven't swiped on yet, in the host's order. */
export const leftToSwipe = (options: PickOption[], mine: Record<string, boolean> | undefined) =>
  options.filter((o) => !(mine && o.placeId in mine));

/** Shortlist rows, best first (yeses, then the host's order). */
export function pickRanking(options: PickOption[], counts: Record<string, number>) {
  return options.map((o, i) => ({ o, i, yes: counts[o.placeId] || 0 })).sort((a, b) => b.yes - a.yes || a.i - b.i);
}
