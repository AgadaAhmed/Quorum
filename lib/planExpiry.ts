// Public plans shouldn't linger in Discover forever. A public plan is considered
// expired 3 days after its event date — or, if it has no date, 3 days after it was
// created. Expired public plans are hidden from Discover (the plan itself is not
// deleted; the creator keeps it). Reversible by design.

export const PUBLIC_PLAN_TTL_DAYS = 3;

type Firestoreish = { seconds: number } | string | null | undefined;

function toMillis(value: Firestoreish): number | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isNaN(t) ? null : t;
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return value.seconds * 1000;
  }
  return null;
}

/**
 * True if a public plan should be hidden from Discover. Anchors to the event's
 * real start (startAt / dateTimestamp — never the `date` label, which can be
 * "Invalid Date" or parse as 2001), falling back to creation time. If neither
 * is known, returns false (we don't hide plans we can't date).
 */
export function isPublicPlanExpired(
  plan: { startAt?: Firestoreish; dateTimestamp?: Firestoreish; createdAt?: Firestoreish },
  now: number = Date.now(),
  ttlDays: number = PUBLIC_PLAN_TTL_DAYS
): boolean {
  const anchor = toMillis(plan.startAt) ?? toMillis(plan.dateTimestamp) ?? toMillis(plan.createdAt);
  if (anchor == null) return false;
  return now > anchor + ttlDays * 24 * 60 * 60 * 1000;
}

/** A plan leaves Home / Active Plans for History this long after its date… */
export const PAST_AFTER_DATE_HOURS = 12;
/** …or, when it has no usable date, this long after it was made. */
export const PAST_UNDATED_DAYS = 14;

/**
 * True once a plan is over and belongs in History. Nothing is deleted: past
 * plans keep their album, recap and chip-in. Undated and undatable plans with
 * no creation time stay active.
 */
export function isPastPlan(
  plan: { startAt?: Firestoreish; dateTimestamp?: Firestoreish; createdAt?: Firestoreish },
  now: number = Date.now()
): boolean {
  // startAt / dateTimestamp are the real time (as on the server). `date` is
  // only a display label ("Sat, Oct 25"), which Date.parse reads as 2001.
  const when = toMillis(plan.startAt) ?? toMillis(plan.dateTimestamp);
  if (when != null) return now > when + PAST_AFTER_DATE_HOURS * 60 * 60 * 1000;
  const made = toMillis(plan.createdAt);
  if (made == null) return false;
  return now > made + PAST_UNDATED_DAYS * 24 * 60 * 60 * 1000;
}
