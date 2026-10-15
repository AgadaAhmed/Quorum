// Calendar clashes (Phase 5): busy times from the phone's own calendars, worked
// out on the phone. Nothing here (or in lib/calendarBusy) ever leaves the device.

export type Busy = [number, number];
export type RawEvent = { startDate: string | Date; endDate: string | Date; allDay?: boolean; availability?: string; status?: string };

/** How long a plan is assumed to take when checking for a clash. */
export const PLAN_LENGTH_MS = 2 * 3600_000;

const ms = (v: string | Date) => (v instanceof Date ? v.getTime() : Date.parse(v));
const pad = (n: number) => String(n).padStart(2, '0');
const hm = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Busy blocks, merged: all-day events, "free" ones and cancelled ones don't count. */
export function busyBlocks(events: RawEvent[]): Busy[] {
  const blocks = (events || [])
    .filter((e) => e && !e.allDay && e.availability !== 'free' && !/^cancel/i.test(e.status || ''))
    .map((e) => [ms(e.startDate), ms(e.endDate)] as Busy)
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  const out: Busy[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (last && b[0] <= last[1]) last[1] = Math.max(last[1], b[1]);
    else out.push([b[0], b[1]]);
  }
  return out;
}

/** The busy block a time overlaps, or null. */
export function clashWith(blocks: Busy[] | null | undefined, startMs: number, endMs = startMs + PLAN_LENGTH_MS): Busy | null {
  return (blocks || []).find(([s, e]) => s < endMs && e > startMs) ?? null;
}

/** "Busy 14:00–16:00 in your calendar". */
export const clashLine = (b: Busy) => `Busy ${hm(b[0])}–${hm(b[1])} in your calendar`;

/** Of the times on offer, the ones still ahead that your calendar is free for. */
export function freeOptionIds(options: { id: string; startMs: number | null }[], blocks: Busy[], now = Date.now()): string[] {
  return options
    .filter((o) => o.startMs != null && o.startMs > now && !clashWith(blocks, o.startMs))
    .map((o) => o.id);
}

/** For "Free?": tonight (17:00–midnight) clear, or what's on. */
export function tonightHint(blocks: Busy[] | null | undefined, now = Date.now()): string | null {
  if (!blocks) return null;
  const d = new Date(now);
  const from = Math.max(now, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 17, 0).getTime());
  const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0).getTime();
  if (from >= to) return null;
  const hit = clashWith(blocks, from, to);
  return hit ? `Your calendar has something tonight at ${hm(Math.max(hit[0], from))}` : 'Your calendar’s clear tonight';
}
