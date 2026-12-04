// Moment drop (Phase 5): once during a plan, everyone going gets "2 minutes to
// snap it" (functions/phase5.js decides when). These helpers time the banner
// and sort the album; the photos carry `drop` = the plan's dropId.

export const DROP_WINDOW_MS = 2 * 60_000;
export const DROP_LATE_MS = 30 * 60_000;

export type DropPhase = { phase: 'live'; secondsLeft: number } | { phase: 'late'; minutesAgo: number };

/** Where we are: the 2 minutes, the late half hour after, or neither. */
export function dropPhase(sentMs: number | null | undefined, now = Date.now()): DropPhase | null {
  if (sentMs == null) return null;
  const since = now - sentMs;
  if (since < 0) return null;
  if (since < DROP_WINDOW_MS) return { phase: 'live', secondsLeft: Math.ceil((DROP_WINDOW_MS - since) / 1000) };
  if (since < DROP_LATE_MS) return { phase: 'late', minutesAgo: Math.max(2, Math.floor(since / 60_000)) };
  return null;
}

/** A drop photo: on time (the 2 minutes) or late. */
export function dropTiming(createdMs: number | null | undefined, sentMs: number | null | undefined): 'onTime' | 'late' | null {
  if (createdMs == null || sentMs == null) return null;
  const d = createdMs - sentMs;
  if (d < -60_000) return null;
  return d <= DROP_WINDOW_MS ? 'onTime' : 'late';
}

/** "1:43" left. */
export const countdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** "The moment · 21:47". */
export function dropHeading(sentMs: number): string {
  const d = new Date(sentMs);
  return `The moment · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Drop photos first (oldest first, the way they came in), then the rest as they were. */
export function sortForDrop<T extends { drop?: string | null; createdMs?: number | null }>(photos: T[], dropId: string | null | undefined): T[] {
  if (!dropId) return photos;
  const inDrop = photos.filter((p) => p.drop === dropId).sort((a, b) => (a.createdMs ?? 0) - (b.createdMs ?? 0));
  return [...inDrop, ...photos.filter((p) => p.drop !== dropId)];
}
