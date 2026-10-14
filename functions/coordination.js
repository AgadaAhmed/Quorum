'use strict';
/**
 * Plan coordination, Phase 1: the decisions behind "find a time", the
 * waitlist, nudges, "1 more yes" and reminders. Pure functions (no Firebase),
 * unit-tested in test/coordination.test.js; index.js wires them to Firestore.
 * Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase1-design.md
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const DEFAULT_TZ = 'Africa/Johannesburg';
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;
const DAY_BEFORE_HOUR = 18;      // "Tomorrow: …" at 18:00 the day before
const TWO_HOURS = 2 * HOUR;
const REMINDER_GRACE_MS = HOUR;  // more than an hour late → dropped, not sent stale
const NUDGE_EVERY_MS = DAY;      // one nudge per person per plan per day

/** Milliseconds from an ISO string, Firestore Timestamp, {seconds}, Date or number. */
function toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof v === 'object') {
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
  }
  return null;
}

/** A usable IANA zone: the plan's own, else Johannesburg. */
function zoneOf(tz) {
  if (typeof tz !== 'string' || !tz) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}

/** Wall-clock reading of an instant in a zone. */
function zonedParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: zoneOf(tz), hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}

/** The instant a wall-clock time happens in a zone (corrects for the zone's offset, DST included). */
function zonedTimeToMs(y, m, d, h, min, tz) {
  const want = Date.UTC(y, m - 1, d, h, min);
  let guess = want;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, tz);
    const seen = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    if (seen === want) break;
    guess += want - seen;
  }
  return guess;
}

const fmt = (ms, tz, opts, locale = 'en-US') =>
  new Intl.DateTimeFormat(locale, { timeZone: zoneOf(tz), ...opts }).format(new Date(ms));
/** "19:00" */
const formatTime = (ms, tz) => fmt(ms, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'en-GB');
/** "Saturday, October 17" — the same shape the app's create screen writes to `date`. */
const formatDay = (ms, tz) => fmt(ms, tz, { weekday: 'long', month: 'long', day: 'numeric' });
const weekdayName = (ms, tz) => fmt(ms, tz, { weekday: 'long' });
/** "Saturday, October 17 · 19:00" */
const lockedDateLabel = (ms, tz) => `${formatDay(ms, tz)} · ${formatTime(ms, tz)}`;

// ── Find a time ──────────────────────────────────────────────────────────────

const isFindATime = (plan) => !!plan && Array.isArray(plan.timeOptions) && plan.timeOptions.length >= MIN_OPTIONS;
const isTimeUnlocked = (plan) => isFindATime(plan) && !plan.lockedOptionId;
const quorumOf = (plan) => Math.max(1, Math.floor(Number(plan && plan.requiredVotes)) || 3);

/** The plan's options with valid ids and dates, in their stored order (max 5). */
function normalizeOptions(timeOptions) {
  if (!Array.isArray(timeOptions)) return [];
  const seen = new Set();
  const out = [];
  for (const o of timeOptions) {
    if (!o || typeof o.id !== 'string' || !o.id || seen.has(o.id)) continue;
    const ms = toMs(o.start);
    if (ms == null) continue;
    seen.add(o.id);
    out.push({ id: o.id, start: new Date(ms).toISOString(), count: 0 });
  }
  return out.slice(0, MAX_OPTIONS);
}

const canMake = (member, optionId) =>
  !!member && Array.isArray(member.availability) && member.availability.includes(optionId);

/** Participants (people who left don't count) who ticked this option. */
function whoCanMake(optionId, members, participants) {
  const inPlan = new Set(participants || []);
  return (members || []).filter((m) => inPlan.has(m.uid) && canMake(m, optionId)).map((m) => m.uid);
}

function tallyOptions(timeOptions, members, participants) {
  return normalizeOptions(timeOptions).map((o) => ({ ...o, count: whoCanMake(o.id, members, participants).length }));
}

/** First to quorum wins: the earliest future option whose count reached the quorum. */
function optionToLock(tallied, required, nowMs) {
  const ready = tallied.filter((o) => o.count >= required && toMs(o.start) > nowMs);
  ready.sort((a, b) => toMs(a.start) - toMs(b.start));
  return ready[0] || null;
}

/** The option most people can make (earliest on ties); null until someone ticks one. */
function leadingOption(tallied, nowMs) {
  const live = tallied.filter((o) => o.count > 0 && toMs(o.start) > nowMs);
  live.sort((a, b) => b.count - a.count || toMs(a.start) - toMs(b.start));
  return live[0] || null;
}

/** What locking an option writes: the plan's time becomes it and the plan confirms. */
function lockFields(plan, option, voters) {
  const ms = toMs(option.start);
  return {
    lockedOptionId: option.id,
    dateTimestamp: new Date(ms).toISOString(),
    date: lockedDateLabel(ms, plan.timeZone),
    status: 'confirmed',
    votes: voters,
  };
}

/**
 * After someone's availability changes: fresh counts, and either a lock or the
 * leading option's people as the plan's votes. Null when the plan isn't an
 * unlocked find-a-time plan.
 */
function timeTallyUpdate(plan, members, nowMs) {
  if (!isTimeUnlocked(plan)) return null;
  const participants = plan.participants || [];
  const tallied = tallyOptions(plan.timeOptions, members, participants);
  const lock = optionToLock(tallied, quorumOf(plan), nowMs);
  if (lock) {
    return { lock, fields: { timeOptions: tallied, ...lockFields(plan, lock, whoCanMake(lock.id, members, participants)) } };
  }
  const lead = leadingOption(tallied, nowMs);
  return { lock: null, fields: { timeOptions: tallied, votes: lead ? whoCanMake(lead.id, members, participants) : [] } };
}

// ── Capacity and waitlist ───────────────────────────────────────────────────

/** Open spots; Infinity when the plan has no cap. */
function spotsLeft(plan) {
  const max = Number(plan && plan.maxParticipants) || 0;
  if (!max) return Infinity;
  return Math.max(0, max - ((plan.participants || []).length));
}

/** Who moves up when spots open: first come, first served. */
function promotions(plan) {
  const inPlan = new Set(plan.participants || []);
  const queue = (plan.waitlist || []).filter((u) => !inPlan.has(u));
  const room = spotsLeft(plan);
  const n = room === Infinity ? queue.length : Math.min(room, queue.length);
  return { promote: queue.slice(0, n), waitlist: queue.slice(n) };
}

/** What a join request does: join, queue, or (for old clients) refuse. */
function joinDecision(plan, uid, { allowWaitlist = false } = {}) {
  const participants = plan.participants || [];
  const waitlist = plan.waitlist || [];
  if (participants.includes(uid)) return { action: 'already-in' };
  if (waitlist.includes(uid)) return { action: 'already-waitlisted', position: waitlist.indexOf(uid) + 1 };
  // Someone already waiting means no jumping the queue, even if a spot is free for a moment.
  if (spotsLeft(plan) > 0 && waitlist.length === 0) return { action: 'join' };
  if (!allowWaitlist) return { action: 'full' };
  return { action: 'waitlist', position: waitlist.length + 1 };
}

// ── Nudges and "1 more yes" ─────────────────────────────────────────────────

/** Said yes (or, before a find-a-time plan locks, ticked any time). */
function hasResponded(plan, members, uid) {
  if (isTimeUnlocked(plan)) {
    const m = (members || []).find((x) => x.uid === uid);
    return !!(m && Array.isArray(m.availability) && m.availability.length > 0);
  }
  return (plan.votes || []).includes(uid);
}

/** Null when `from` may nudge `to` now, else why not. */
function nudgeRefusal({ plan, members, from, to, lastNudgeMs, nowMs }) {
  if (!plan) return 'not-found';
  if (!from || !to || from === to) return 'invalid';
  const p = plan.participants || [];
  if (!p.includes(from) || !p.includes(to)) return 'not-member';
  if (plan.status !== 'pending') return 'not-pending';
  if (hasResponded(plan, members, to)) return 'already-voted';
  if (lastNudgeMs != null && nowMs - lastNudgeMs < NUDGE_EVERY_MS) return 'too-soon';
  return null;
}

/**
 * "{title} needs 1 more yes!" goes once per plan, when a pending plan is one
 * yes short, to the participants who haven't said yes (to the leading time,
 * on a find-a-time plan). [] when it's not due.
 */
function oneMoreYesRecipients(plan, members, nowMs) {
  if (!plan || plan.status !== 'pending' || plan.oneMoreYesSent) return [];
  const need = quorumOf(plan);
  if (need < 2) return [];
  const participants = plan.participants || [];
  let yes;
  if (isFindATime(plan)) {
    if (plan.lockedOptionId) return [];
    const lead = leadingOption(tallyOptions(plan.timeOptions, members, participants), nowMs);
    if (!lead) return [];
    yes = whoCanMake(lead.id, members, participants);
  } else {
    yes = plan.votes || [];
  }
  if (yes.length !== need - 1) return [];
  // Momentum means someone besides the host said yes — not just the host's
  // own ticks when they made the plan.
  if (!yes.some((u) => u !== plan.createdBy)) return [];
  return participants.filter((u) => !yes.includes(u));
}

// ── Reminders ───────────────────────────────────────────────────────────────

/** 18:00 local on the calendar day before the plan. */
function dayBeforeFireMs(startMs, tz) {
  const p = zonedParts(startMs, tz);
  const prev = new Date(Date.UTC(p.y, p.m - 1, p.d) - DAY);
  return zonedTimeToMs(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), DAY_BEFORE_HOUR, 0, tz);
}

/**
 * Reminders due now. Each goes once (sent-flags), not before its moment, not
 * more than an hour late, and not if the plan was confirmed after that moment.
 */
function dueReminders(plan, nowMs) {
  if (!plan || plan.status !== 'confirmed') return [];
  const start = toMs(plan.startAt) ?? toMs(plan.dateTimestamp);
  if (start == null || start <= nowMs) return [];
  const sent = plan.reminders || {};
  const confirmedAt = toMs(plan.confirmedAt);
  const out = [];
  const check = (kind, fireAt) => {
    if (sent[kind]) return;
    if (nowMs < fireAt || nowMs >= fireAt + REMINDER_GRACE_MS) return;
    if (confirmedAt != null && confirmedAt > fireAt) return;
    out.push(kind);
  };
  check('dayBefore', dayBeforeFireMs(start, plan.timeZone));
  check('twoHour', start - TWO_HOURS);
  return out;
}

/** Reminders go to the people who said yes and are still in the plan. */
function reminderRecipients(plan) {
  const inPlan = new Set(plan.participants || []);
  return (plan.votes || []).filter((u) => inPlan.has(u));
}

function reminderMessage(kind, plan) {
  const start = toMs(plan.startAt) ?? toMs(plan.dateTimestamp);
  const time = formatTime(start, plan.timeZone);
  const title = plan.title || 'Your plan';
  const where = (plan.place && plan.place.name) || plan.location || '';
  if (kind === 'dayBefore') {
    return { title: `Tomorrow: ${title}`, body: `Starts at ${time}${where ? ` · ${where}` : ''}.`, type: 'plan_reminder_day' };
  }
  return { title: `2 hours to go: ${title}`, body: `Starts at ${time}. Tap if you're on your way.`, type: 'plan_reminder_2h' };
}

/** The "Quorum reached!" push, naming the time when one was picked. */
function confirmedMessage(plan) {
  const title = plan.title || 'Your plan';
  const ms = toMs(plan.dateTimestamp);
  if (plan.lockedOptionId && ms != null) {
    return { title: 'Quorum reached!', body: `It's ${weekdayName(ms, plan.timeZone)} ${formatTime(ms, plan.timeZone)}. "${title}" is on!` };
  }
  return { title: 'Quorum reached!', body: `"${title}" has enough votes — it's confirmed!` };
}

/**
 * Server bookkeeping that follows a plan write: `startAt` mirrors the plan's
 * time (the reminder query needs one Timestamp type; the app writes ISO strings
 * and the website Timestamps), a moved time resets the reminders, and the
 * confirm moment is recorded.
 */
function scheduleChanges(before, after) {
  const out = {};
  const start = toMs(after.dateTimestamp);
  if (start !== toMs(after.startAt)) out.startAtMs = start;
  if (before && toMs(before.dateTimestamp) !== start && after.reminders) out.resetReminders = true;
  if (before && before.status !== 'confirmed' && after.status === 'confirmed' && !after.confirmedAt) out.confirmedNow = true;
  return out;
}

module.exports = {
  DEFAULT_TZ, MIN_OPTIONS, MAX_OPTIONS, NUDGE_EVERY_MS, HOUR,
  toMs, zoneOf, zonedParts, zonedTimeToMs, formatTime, formatDay, weekdayName, lockedDateLabel,
  isFindATime, isTimeUnlocked, quorumOf, normalizeOptions, whoCanMake, tallyOptions,
  optionToLock, leadingOption, lockFields, timeTallyUpdate,
  spotsLeft, promotions, joinDecision,
  hasResponded, nudgeRefusal, oneMoreYesRecipients,
  dayBeforeFireMs, dueReminders, reminderRecipients, reminderMessage, confirmedMessage, scheduleChanges,
};
