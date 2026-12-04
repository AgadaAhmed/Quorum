// After the plan (Phase 3): did it happen, the recap, chip in, stats. Pure
// helpers, unit-tested. The server settles outcomes and keeps the streaks
// (functions/afterplan.js); these shape what the screens show.
import type { CoordinationPlan, PlanMember } from './coordinationCore';
import { planStartMs } from './mapCore';

const HOUR = 3600_000;
/** The "Did it happen?" card shows from an hour after the start, for a week. */
const ASK_FROM_MS = HOUR;
const ASK_UNTIL_MS = 7 * 24 * HOUR;

export type ChipIn = { amount: number; mode: 'each' | 'split'; payTo?: string; note?: string };
export type AfterPlan = CoordinationPlan & {
  createdBy?: string;
  happened?: 'yes' | 'no' | null;
  happenedYes?: number;
  happenedNo?: number;
  chipIn?: ChipIn | null;
  chipInConfirmed?: Record<string, boolean>;
};
export type UserStats = { happened: number; thisYear: number; weekStreak: number; bestWeekStreak: number };
export type SquadStats = { happened?: number; streak?: number; bestStreak?: number };

/** Ask me: I'm in a confirmed plan that started 1 h–7 days ago and I haven't answered. */
export function askHappenedVisible(plan: AfterPlan, uid: string, members: PlanMember[], now = Date.now()): boolean {
  if (plan.status !== 'confirmed' || !(plan.participants || []).includes(uid)) return false;
  const start = planStartMs(plan.dateTimestamp);
  if (start == null || now - start < ASK_FROM_MS || now - start > ASK_UNTIL_MS) return false;
  const mine = members.find((x) => x.uid === uid);
  return mine?.happened !== true && mine?.happened !== false;
}

/** Who was there: in the plan, said yes or that it happened, and didn't say it didn't. */
export function attendees(plan: AfterPlan, members: PlanMember[]): string[] {
  if (plan.happened !== 'yes') return [];
  const byUid = new Map(members.map((x) => [x.uid, x]));
  return (plan.participants || []).filter((u) => {
    const mm = byUid.get(u);
    if (mm?.happened === false) return false;
    return (plan.votes || []).includes(u) || mm?.happened === true;
  });
}

/** Who's going: yes votes still in the plan (everyone in it before anyone votes). */
export function chipInGoing(plan: AfterPlan): string[] {
  const participants = plan.participants || [];
  const yes = (plan.votes || []).filter((u) => participants.includes(u));
  return yes.length ? yes : participants;
}

/** Each person's share: the amount, or the total split (rounded up to the cent). */
export function chipInShare(chipIn: Pick<ChipIn, 'amount' | 'mode'> | null | undefined, going: number): number {
  const amount = Number(chipIn?.amount) || 0;
  if (!chipIn || chipIn.mode !== 'split') return amount;
  return going > 0 ? Math.ceil((amount * 100) / going) / 100 : amount;
}

export const formatRand = (n: number) => `R${Number.isInteger(n) ? n : n.toFixed(2)}`;

export type PaidStatus = 'host' | 'confirmed' | 'paid' | 'unpaid';
export function paidStatus(plan: AfterPlan, members: PlanMember[], uid: string): PaidStatus {
  if (uid === plan.createdBy) return 'host';
  if (plan.chipInConfirmed?.[uid]) return 'confirmed';
  if (members.find((x) => x.uid === uid)?.paid) return 'paid';
  return 'unpaid';
}

const n = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);
export function statsFromDoc(data: any): UserStats {
  return { happened: n(data?.happened), thisYear: n(data?.thisYear), weekStreak: n(data?.weekStreak), bestWeekStreak: n(data?.bestWeekStreak) };
}

/** "🔥 6 in a row · 14 happened" (a streak shows from 2). */
export function squadStatsLabel(stats: SquadStats | null | undefined): string | null {
  if (!stats || !stats.happened) return null;
  const streak = stats.streak || 0;
  return streak >= 2 ? `🔥 ${streak} in a row · ${stats.happened} happened` : `${stats.happened} happened`;
}

/** "Do it again": the same title, place, category, squad and people, at the
 *  same weekday and time in the next week that's still ahead. */
export type AgainPlan = AfterPlan & {
  title?: string; squadId?: string | null; category?: string | null; categories?: string[];
  place?: { placeId?: string; name?: string; address?: string; lat?: number; lng?: number } | null;
};
export function doItAgain(plan: AgainPlan, uid: string, now = Date.now()) {
  const WEEK = 7 * 24 * HOUR;
  const start = planStartMs(plan.dateTimestamp);
  let when: Date | null = null;
  if (start != null) {
    let t = start;
    while (t <= now + HOUR) t += WEEK;
    when = new Date(t);
  }
  const pl = plan.place;
  const place = pl && pl.name && Number.isFinite(pl.lat) && Number.isFinite(pl.lng)
    ? { name: pl.name, lat: pl.lat as number, lng: pl.lng as number, ...(pl.placeId ? { placeId: pl.placeId } : {}), ...(pl.address ? { address: pl.address } : {}) }
    : null;
  return {
    title: plan.title || '',
    when,
    invite: (plan.participants || []).filter((u) => u !== uid),
    squadId: plan.squadId || undefined,
    place,
    category: plan.category || plan.categories?.[0] || '',
  };
}
