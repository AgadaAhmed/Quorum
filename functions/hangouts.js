'use strict';
/**
 * Plan coordination, Phase 2 ("coming back between plans"): free now, the
 * Thursday weekend prompt, the ideas board, squads' weekly plans. Pure
 * decisions (no Firebase), unit-tested in test/hangouts.test.js; index.js
 * wires them to Firestore.
 * Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase2-design.md
 */
const co = require('./coordination');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** Free-match pushes per person per day. */
const FREE_PUSHES_PER_DAY = 2;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** 'YYYY-MM-DD' — the calendar day of an instant in a zone. */
function dateKey(ms, tz) {
  const p = co.zonedParts(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** Local midnight (as a UTC date) and weekday of an instant in a zone. */
function localDay(ms, tz) {
  const p = co.zonedParts(ms, tz);
  const midnightUtc = Date.UTC(p.y, p.m - 1, p.d);
  return { midnightUtc, dow: new Date(midnightUtc).getUTCDay() };
}

/** The instant of a local wall-clock time on the day `utcDateMs` names. */
function atLocal(utcDateMs, h, min, tz) {
  const d = new Date(utcDateMs);
  return co.zonedTimeToMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, min, tz);
}

// ── Free now ────────────────────────────────────────────────────────────────

const isFreeLive = (f, nowMs) => !!f && (co.toMs(f.until) ?? 0) > nowMs;

/** Both people are still free and their windows share some time from now on. */
function freeOverlap(a, b, nowMs) {
  if (!isFreeLive(a, nowMs) || !isFreeLive(b, nowMs)) return false;
  const start = Math.max(co.toMs(a.from) ?? nowMs, co.toMs(b.from) ?? nowMs, nowMs);
  const end = Math.min(co.toMs(a.until), co.toMs(b.until));
  return start < end;
}

/**
 * Friends worth telling `me` about: free in an overlapping window, and each
 * names the other in their viewers (both chose to show each other).
 */
function freeMatches(me, others, nowMs) {
  const mine = new Set(me.viewers || []);
  return (others || [])
    .filter((o) => o.uid !== me.uid && mine.has(o.uid) && (o.viewers || []).includes(me.uid) && freeOverlap(me, o, nowMs))
    .map((o) => o.uid);
}

const todayLog = (log, day) => (log && log.day === day ? log : { day, count: 0, about: [] });

/** Who's still worth mentioning to someone today ([] once they've had their two). */
function freePushAllowance(log, aboutUids, day) {
  const today = todayLog(log, day);
  if (today.count >= FREE_PUSHES_PER_DAY) return [];
  return (aboutUids || []).filter((u) => !today.about.includes(u));
}

function freeLogAfter(log, mentioned, day) {
  const today = todayLog(log, day);
  return { day, count: today.count + 1, about: [...today.about, ...mentioned] };
}

/** When two windows overlap: tonight if either is tonight, else the weekend. */
const overlapWord = (a, b) => (a.window === 'tonight' || b.window === 'tonight' ? 'tonight' : 'this weekend');

function namesPhrase(names) {
  if (names.length <= 1) return names[0] || 'A friend';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

function freeMatchMessage(names, word) {
  return {
    title: `${namesPhrase(names)} ${names.length === 1 ? 'is' : 'are'} free ${word} too`,
    body: 'Start a plan?',
  };
}

// ── Thursday prompt ─────────────────────────────────────────────────────────

/** This weekend: Friday 00:00 → Monday 00:00 local (Mon–Thu: the coming one; Fri–Sun: the current one). */
function weekendWindow(nowMs, tz) {
  const { midnightUtc, dow } = localDay(nowMs, tz);
  const offset = dow === 6 ? -1 : dow === 0 ? -2 : 5 - dow; // days to that Friday
  const friday = midnightUtc + offset * DAY;
  return { startMs: atLocal(friday, 0, 0, tz), endMs: atLocal(friday + 3 * DAY, 0, 0, tz) };
}

/** Everyone not already in a plan this weekend, not already asked, and not opted out. */
function weeklyRecipients(users, busy, sent) {
  return (users || []).filter((u) => !busy.has(u.uid) && !sent.has(u.uid)
    && !(u.notificationPrefs && u.notificationPrefs.weekly === false));
}

/** Friends of `user` who are free this weekend and show it to them. */
function freeFriendCount(user, freeDocs, weekend, nowMs) {
  const friends = new Set(user.friends || []);
  const span = { from: weekend.startMs, until: weekend.endMs };
  return (freeDocs || []).filter((f) => friends.has(f.uid) && (f.viewers || []).includes(user.uid)
    && freeOverlap(f, span, nowMs)).length;
}

function weeklyMessage(n) {
  return {
    title: "What's the weekend plan?",
    body: n > 0
      ? `${n} ${n === 1 ? 'friend is' : 'friends are'} free this weekend. Start something?`
      : "See who's free and pick an idea.",
  };
}

// ── Ideas ───────────────────────────────────────────────────────────────────

const clampThreshold = (t) => Math.max(2, Math.min(10, Math.floor(Number(t)) || 3));

/** Ask the keen people to make it a plan: open, not asked yet, and enough of them. */
const ideaPromptDue = (idea) => !!idea && idea.status === 'open' && !idea.promptedAt
  && Array.isArray(idea.keen) && idea.keen.length >= clampThreshold(idea.threshold);

function ideaPromptMessage(idea) {
  return { title: `${idea.keen.length} of you would go`, body: `${idea.text} — make it a plan?` };
}

// ── Squads' weekly plans ────────────────────────────────────────────────────

function parseHm(time) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ''));
  return m ? { h: Number(m[1]), min: Number(m[2]) } : null;
}

/** The next time a weekly plan happens, strictly after now, in its own zone. */
function nextOccurrence(rec, nowMs) {
  const hm = parseHm(rec && rec.time);
  if (!hm || !Number.isInteger(rec.weekday) || rec.weekday < 0 || rec.weekday > 6) return null;
  const tz = co.zoneOf(rec.timeZone);
  const { midnightUtc, dow } = localDay(nowMs, tz);
  for (let add = 0; add <= 7; add++) {
    if ((dow + add) % 7 !== rec.weekday) continue;
    const ms = atLocal(midnightUtc + add * DAY, hm.h, hm.min, tz);
    if (ms > nowMs) return ms;
  }
  return null;
}

/** The occurrence to create now: within the lead time and not made yet. */
function dueOccurrence(rec, nowMs) {
  if (!rec || rec.active === false) return null;
  const startMs = nextOccurrence(rec, nowMs);
  if (startMs == null) return null;
  const leadDays = Math.max(1, Math.min(6, Math.floor(Number(rec.leadDays)) || 3));
  if (startMs - nowMs > leadDays * DAY) return null;
  const key = dateKey(startMs, co.zoneOf(rec.timeZone));
  if (rec.lastCreatedFor === key) return null;
  return { startMs, dateKey: key };
}

/** The plan a weekly plan makes for one occurrence (the caller adds inviteCode + createdAt). */
function recurringPlanFields(rec, squad, startMs) {
  const members = Array.isArray(squad.members) ? squad.members : [];
  const host = members.includes(rec.createdBy) ? rec.createdBy : squad.createdBy;
  const tz = co.zoneOf(rec.timeZone);
  return {
    title: rec.title,
    description: '',
    location: rec.location || '',
    date: co.lockedDateLabel(startMs, tz),
    dateTimestamp: new Date(startMs).toISOString(),
    timeZone: tz,
    category: null,
    requiredVotes: Math.max(2, Math.min(50, Math.floor(Number(rec.requiredVotes)) || 3)),
    isPaid: false,
    price: 0,
    votes: [],
    participants: [...new Set([host, ...members])].filter(Boolean),
    createdBy: host,
    isPublic: false,
    status: 'pending',
    poll: null,
    voteDeadline: null,
    maxParticipants: null,
    lat: null,
    lng: null,
    place: null,
    coverGifUrl: null,
    coverStillUrl: null,
    coverImageUrl: null,
    squadId: rec.squadId,
    fromRecurringId: rec.id,
  };
}

function recurringMessage(plan) {
  const ms = co.toMs(plan.dateTimestamp);
  const when = ms == null ? '' : `${co.weekdayName(ms, plan.timeZone)} ${co.formatTime(ms, plan.timeZone)}. `;
  return { title: `${plan.title} is on again`, body: `${when}Are you in?` };
}

module.exports = {
  FREE_PUSHES_PER_DAY, WEEKDAYS,
  dateKey, isFreeLive, freeOverlap, freeMatches, freePushAllowance, freeLogAfter, overlapWord, freeMatchMessage,
  weekendWindow, weeklyRecipients, freeFriendCount, weeklyMessage,
  clampThreshold, ideaPromptDue, ideaPromptMessage,
  parseHm, nextOccurrence, dueOccurrence, recurringPlanFields, recurringMessage,
};
