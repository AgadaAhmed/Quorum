// The home-screen widget's "next plan": the soonest plan you're in that hasn't
// finished (or the one under way), with a countdown. Pure, unit-tested.
import { planStartMs } from '../lib/mapCore';

export type NextPlan = { id: string; title: string; startMs: number | null; votes: number; needed: number; on: boolean };

const HOUR = 3600_000;
/** A plan stays on the widget until 3 h after it starts. */
const SHOWN_AFTER_START = 3 * HOUR;

const stillOn = (startMs: number | null, now: number) => startMs == null || startMs >= now - SHOWN_AFTER_START;

/** Your live plans, soonest first (undated ones last), trimmed for the widget to keep. */
export function upcomingPlans(plans: any[], uid: string, now = Date.now(), max = 5): NextPlan[] {
  const startOf = (p: any) => planStartMs(p.startAt) ?? planStartMs(p.dateTimestamp);
  return (plans || [])
    .filter((p) => p && (p.participants || []).includes(uid)
      && (p.status === 'pending' || p.status === 'confirmed') && !(p.archivedBy || []).includes(uid))
    .map((p) => ({ p, start: startOf(p) }))
    .filter((x) => stillOn(x.start, now))
    .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
    .slice(0, max)
    .map(({ p, start }) => ({
      id: String(p.id),
      title: String(p.title || 'Your plan').slice(0, 60),
      startMs: start,
      votes: (p.votes || []).length,
      needed: Math.max(1, Number(p.requiredVotes) || 1),
      on: p.status === 'confirmed',
    }));
}

/** What the widget shows now from the list the app last saved (it rolls on by itself as plans pass). */
export function nextFromSaved(saved: NextPlan[] | null | undefined, now = Date.now()): NextPlan | null {
  return (Array.isArray(saved) ? saved : []).find((n) => n && stillOn(n.startMs, now)) ?? null;
}

export const pickNextPlan = (plans: any[], uid: string, now = Date.now()) => upcomingPlans(plans, uid, now, 1)[0] ?? null;

/** "Sat 18:00 · in 2 days" / "Today 19:30 · in 3 h" / "On now" / "Date to be decided". */
export function whenLine(startMs: number | null, now = Date.now()): string {
  if (startMs == null) return 'Date to be decided';
  const d = new Date(startMs);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const diff = startMs - now;
  if (diff <= 0) return 'On now';
  const sameDay = d.toDateString() === new Date(now).toDateString();
  const day = sameDay ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' });
  const mins = Math.round(diff / 60000);
  const days = Math.round(mins / (24 * 60));
  const rel = mins < 60 ? `in ${mins} min` : mins < 24 * 60 ? `in ${Math.round(mins / 60)} h` : `in ${days} ${days === 1 ? 'day' : 'days'}`;
  return `${day} ${hm} · ${rel}`;
}

export const statusLine = (n: NextPlan) => (n.on ? 'It’s on ✓' : `${Math.min(n.votes, n.needed)}/${n.needed} in`);
