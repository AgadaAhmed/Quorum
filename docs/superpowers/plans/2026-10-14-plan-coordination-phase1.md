# Plan Coordination Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Execution note (2026-10-14): executed inline by the same session that wrote it (the user asked for no
> check-ins). Server logic, rules and tests carry full code here; UI tasks give exact files, props, copy
> and behaviour, and their code is written during execution against the contracts below.

**Goal:** Ship find-a-time, capacity + auto-promoting waitlist, +1 headcount, nudges + "1 more yes",
server reminders, "on my way" with free ETAs, and calendar improvements — in the Quorum app AND the
website (full parity, including browser push).

**Architecture:** Server-led (spec approach B). Each person writes only their own record at
`plans/{planId}/members/{uid}`; Cloud Functions make every shared decision in transactions (tally +
lock, promote, nudge limits, "1 more yes", reminders). Pure decision logic lives in
`functions/coordination.js` (no Firebase, unit-tested with `node:test`); `functions/index.js` wires it to
Firestore. Clients render server-maintained fields and call a few callables.

**Tech Stack:** Firebase Functions v2 (Node 22), Firestore rules + `@firebase/rules-unit-testing`,
Expo SDK 55 / React Native (expo-location, expo-task-manager, expo-calendar), React 18 + Vite + Tailwind
(website), Firebase JS SDK 12 messaging (web push), maplibre-gl (web map).

Spec: `docs/superpowers/specs/2026-10-14-plan-coordination-phase1-design.md`

---

## Data contract (shared by every task)

`plans/{planId}` — fields added by this phase:

| Field | Type | Written by |
|---|---|---|
| `timeOptions` | `{ id: string; start: string /*ISO*/; count: number }[]` (2–5) | client at create (count 0), then server only |
| `lockedOptionId` | `string \| null` | server |
| `timeZone` | IANA string | client at create |
| `waitlist` | `string[]` (uids, in order) | server |
| `reminders` | `{ dayBefore?: true; twoHour?: true }` | server |
| `oneMoreYesSent` | `boolean` | server |
| `startAt` | `Timestamp` (normalised `dateTimestamp`, for the reminder query) | server |
| `confirmedAt` | `Timestamp` | server |

Find-a-time plans are created with `date: 'Finding a time'`, `dateTimestamp: null`, `votes: []`,
`status: 'pending'`. Before a lock the server keeps `votes` = the people who can make the **leading**
option, so home cards keep showing meaningful progress. Locking writes `lockedOptionId`, `date`
("Saturday, October 18 · 19:00"), `dateTimestamp` (ISO), `status: 'confirmed'`, `votes`, `startAt`,
`confirmedAt`.

`plans/{planId}/members/{uid}` (owner-written, participants read):

```ts
{ availability?: string[]; plusOnes?: number /*0..5*/;
  onMyWay?: { mode: 'drive'|'walk'|'transit'; lat: number; lng: number; etaMinutes: number|null;
              arrived?: boolean; startedAt: Timestamp; updatedAt: Timestamp } | null;
  updatedAt: Timestamp /* serverTimestamp() on every write */ }
```

`nudges/{planId}__{from}__{to}` — `{ planId, from, to, at }`, server only (no client access).

`users/{uid}.notificationPrefs` — `{ nudges?: boolean; reminders?: boolean; waitlist?: boolean;
oneMoreYes?: boolean }` (absent = on). `users/{uid}/private/info.webPushTokens: string[]`.

Callables (all `us-central1`): `joinPlanByCode({ code, allowWaitlist? })`,
`joinWaitlist({ planId })`, `leaveWaitlist({ planId })`, `lockPlanTime({ planId, optionId })`,
`nudgeFriend({ planId, toUid })`.

Push `data.type` values added: `one_more_yes`, `nudge`, `waitlist_promoted`, `plan_reminder_day`,
`plan_reminder_2h` (all carry `planId`).

---

## File map

**Quorum (app + server) repo**
- Create `functions/coordination.js` — pure decisions (time, waitlist, nudges, reminders, labels).
- Create `functions/test/coordination.test.js` — node:test unit tests.
- Create `functions/test/integration/coordination.int.test.js` — emulator end-to-end (tally→lock, promote).
- Modify `functions/index.js` — `pushToUids` (categories, web tokens, guests), coordination triggers/callables, scheduler.
- Modify `functions/package.json` — `test` script.
- Modify `firestore.rules`, `firestore.indexes.json`, `rules-test/test.js`.
- Create `scripts/backfill-plan-startAt.mjs`.
- Create `lib/coordinationCore.ts` (+ `__tests__/coordinationCore.test.ts`) — pure client helpers.
- Create `lib/coordination.ts` — Firestore/callable wrappers.
- Create `lib/onMyWay.ts` — trip tracking (foreground service task, like SOS).
- Create `lib/planCalendar.ts` — add/update calendar events.
- Create `components/create-plan/TimeOptionsEditor.tsx`.
- Create `components/plan-detail/TimeOptionsCard.tsx`, `WaitlistCard.tsx`, `GuestsStepper.tsx`,
  `OnMyWayCard.tsx`, `TravelMap.tsx`, `CalendarPrompt.tsx`.
- Modify `app/create-plan.tsx`, `app/plan-detail.tsx`, `app/(tabs)/discover.tsx`, `app/join/[code].tsx`,
  `app/settings.tsx`, `app/_layout.tsx`.

**quorum-web repo**
- Create `src/lib/coordination.ts` (+ `.test.ts`), `src/lib/calendar.ts` (+ `.test.ts`), `src/lib/webPush.ts`,
  `src/lib/onMyWay.ts`, `public/firebase-messaging-sw.js`.
- Create `src/components/TimeOptions.tsx`, `TimeOptionsField.tsx`, `WaitlistPanel.tsx`, `OnMyWay.tsx`,
  `PushPrompt.tsx`, `CalendarButtons.tsx`.
- Modify `src/lib/plans.ts`, `src/components/PlanForm.tsx`, `src/pages/CreatePlan.tsx`,
  `src/pages/EventDetail.tsx`, `src/components/PlanRoster.tsx`, `src/pages/Discover.tsx`,
  `src/pages/JoinPlan.tsx`, `src/pages/Settings.tsx`.

---

## Part A — Server

### Task A1: Pure coordination logic

**Files:** Create `functions/coordination.js`, `functions/test/coordination.test.js`; modify `functions/package.json`.

- [ ] **Step 1: Add the test script** — in `functions/package.json` `scripts`: `"test": "node --test test/"`.
- [ ] **Step 2: Write the failing tests** — `functions/test/coordination.test.js`:

```js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const co = require('../coordination');

const H = 3600 * 1000;
const JHB = 'Africa/Johannesburg';
// Saturday 17 Oct 2026, 19:00 in Johannesburg (UTC+2) = 17:00Z.
const SAT_19 = Date.UTC(2026, 9, 17, 17, 0);
const iso = (ms) => new Date(ms).toISOString();

test('toMs reads every date shape a plan can hold', () => {
  assert.equal(co.toMs(iso(SAT_19)), SAT_19);
  assert.equal(co.toMs({ toMillis: () => 5 }), 5);
  assert.equal(co.toMs({ seconds: 2, nanoseconds: 0 }), 2000);
  assert.equal(co.toMs(7), 7);
  assert.equal(co.toMs(null), null);
  assert.equal(co.toMs('not a date'), null);
});

test('zoneOf falls back to Johannesburg for missing or bad zones', () => {
  assert.equal(co.zoneOf(undefined), JHB);
  assert.equal(co.zoneOf('Not/AZone'), JHB);
  assert.equal(co.zoneOf('Europe/London'), 'Europe/London');
});

test('zonedTimeToMs converts wall-clock times, across DST', () => {
  assert.equal(co.zonedTimeToMs(2026, 10, 16, 18, 0, JHB), Date.UTC(2026, 9, 16, 16, 0));
  // London leaves BST on Sun 25 Oct 2026.
  assert.equal(co.zonedTimeToMs(2026, 10, 24, 18, 0, 'Europe/London'), Date.UTC(2026, 9, 24, 17, 0));
  assert.equal(co.zonedTimeToMs(2026, 10, 25, 18, 0, 'Europe/London'), Date.UTC(2026, 9, 25, 18, 0));
});

test('labels use the plan time zone', () => {
  assert.equal(co.formatTime(SAT_19, JHB), '19:00');
  assert.equal(co.formatDay(SAT_19, JHB), 'Saturday, October 17');
  assert.equal(co.lockedDateLabel(SAT_19, JHB), 'Saturday, October 17 · 19:00');
});

test('dayBeforeFireMs is 18:00 local on the previous day', () => {
  assert.equal(co.dayBeforeFireMs(SAT_19, JHB), Date.UTC(2026, 9, 16, 16, 0));
});

const confirmed = (extra = {}) => ({
  status: 'confirmed', title: 'Sunday 5-a-side', timeZone: JHB,
  dateTimestamp: iso(SAT_19), participants: ['a', 'b', 'c'], votes: ['a', 'b'], ...extra,
});

test('dueReminders: day-before fires in its hour, once, and never late', () => {
  const fire = Date.UTC(2026, 9, 16, 16, 0);
  assert.deepEqual(co.dueReminders(confirmed(), fire - 60000), []);
  assert.deepEqual(co.dueReminders(confirmed(), fire + 5 * 60000), ['dayBefore']);
  assert.deepEqual(co.dueReminders(confirmed(), fire + 61 * 60000), []);
  assert.deepEqual(co.dueReminders(confirmed({ reminders: { dayBefore: true } }), fire + 5 * 60000), []);
  assert.deepEqual(co.dueReminders(confirmed({ status: 'pending' }), fire + 5 * 60000), []);
});

test('dueReminders: skipped when the plan was confirmed after the reminder moment', () => {
  const fire = Date.UTC(2026, 9, 16, 16, 0);
  assert.deepEqual(co.dueReminders(confirmed({ confirmedAt: { toMillis: () => fire + 60000 } }), fire + 5 * 60000), []);
  assert.deepEqual(co.dueReminders(confirmed({ confirmedAt: { toMillis: () => fire - H } }), fire + 5 * 60000), ['dayBefore']);
});

test('dueReminders: the 2-hour reminder', () => {
  assert.deepEqual(co.dueReminders(confirmed(), SAT_19 - 2 * H + 60000), ['twoHour']);
  assert.deepEqual(co.dueReminders(confirmed(), SAT_19 + 60000), []);
});

test('reminderRecipients are yes-voters still in the plan', () => {
  assert.deepEqual(co.reminderRecipients(confirmed({ votes: ['a', 'b', 'x'] })), ['a', 'b']);
});

test('reminderMessage text', () => {
  const day = co.reminderMessage('dayBefore', confirmed({ location: 'Zoo Lake' }));
  assert.equal(day.title, 'Tomorrow: Sunday 5-a-side');
  assert.equal(day.body, 'Starts at 19:00 · Zoo Lake.');
  assert.equal(day.type, 'plan_reminder_day');
  const two = co.reminderMessage('twoHour', confirmed());
  assert.equal(two.title, '2 hours to go: Sunday 5-a-side');
  assert.equal(two.type, 'plan_reminder_2h');
});

const NOW = Date.UTC(2026, 9, 14, 8, 0);
const timePlan = (extra = {}) => ({
  status: 'pending', title: 'Braai', timeZone: JHB, requiredVotes: 2,
  participants: ['a', 'b', 'c'], votes: [],
  timeOptions: [
    { id: 'o1', start: iso(SAT_19), count: 0 },
    { id: 'o2', start: iso(SAT_19 + 24 * H), count: 0 },
  ],
  ...extra,
});

test('tallyOptions counts participants only', () => {
  const members = [
    { uid: 'a', availability: ['o1', 'o2'] },
    { uid: 'b', availability: ['o2'] },
    { uid: 'gone', availability: ['o1', 'o2'] },
  ];
  const t = co.tallyOptions(timePlan().timeOptions, members, ['a', 'b', 'c']);
  assert.deepEqual(t.map((o) => [o.id, o.count]), [['o1', 1], ['o2', 2]]);
});

test('optionToLock picks the earliest option at quorum, never a past one', () => {
  const t = [
    { id: 'late', start: iso(SAT_19 + H), count: 2 },
    { id: 'early', start: iso(SAT_19), count: 2 },
    { id: 'past', start: iso(NOW - H), count: 9 },
  ];
  assert.equal(co.optionToLock(t, 2, NOW).id, 'early');
  assert.equal(co.optionToLock(t, 3, NOW), null);
});

test('leadingOption: most people, earliest on ties, none when nobody ticked', () => {
  assert.equal(co.leadingOption([{ id: 'x', start: iso(SAT_19 + H), count: 1 }, { id: 'y', start: iso(SAT_19), count: 1 }], NOW).id, 'y');
  assert.equal(co.leadingOption([{ id: 'x', start: iso(SAT_19), count: 0 }], NOW), null);
});

test('timeTallyUpdate before quorum: counts + votes for the leading option', () => {
  const out = co.timeTallyUpdate(timePlan(), [{ uid: 'a', availability: ['o2'] }], NOW);
  assert.equal(out.lock, null);
  assert.deepEqual(out.fields.votes, ['a']);
  assert.deepEqual(out.fields.timeOptions.map((o) => o.count), [0, 1]);
});

test('timeTallyUpdate at quorum: locks and confirms', () => {
  const members = [{ uid: 'a', availability: ['o1'] }, { uid: 'b', availability: ['o1', 'o2'] }];
  const out = co.timeTallyUpdate(timePlan(), members, NOW);
  assert.equal(out.lock.id, 'o1');
  assert.equal(out.fields.status, 'confirmed');
  assert.equal(out.fields.lockedOptionId, 'o1');
  assert.equal(out.fields.dateTimestamp, iso(SAT_19));
  assert.equal(out.fields.date, 'Saturday, October 17 · 19:00');
  assert.deepEqual(out.fields.votes, ['a', 'b']);
});

test('timeTallyUpdate does nothing once locked or on a normal plan', () => {
  assert.equal(co.timeTallyUpdate(timePlan({ lockedOptionId: 'o1' }), [], NOW), null);
  assert.equal(co.timeTallyUpdate({ status: 'pending', participants: ['a'] }, [], NOW), null);
});

test('promotions fill open spots in waitlist order', () => {
  assert.deepEqual(co.promotions({ maxParticipants: 3, participants: ['a', 'b'], waitlist: ['x', 'y'] }),
    { promote: ['x'], waitlist: ['y'] });
  assert.deepEqual(co.promotions({ maxParticipants: null, participants: ['a'], waitlist: ['x', 'y'] }),
    { promote: ['x', 'y'], waitlist: [] });
  assert.deepEqual(co.promotions({ maxParticipants: 2, participants: ['a', 'b'], waitlist: ['x'] }),
    { promote: [], waitlist: ['x'] });
  assert.deepEqual(co.promotions({ maxParticipants: 3, participants: ['a', 'x'], waitlist: ['x', 'y'] }),
    { promote: ['y'], waitlist: [] });
});

test('joinDecision', () => {
  const plan = { maxParticipants: 2, participants: ['a', 'b'], waitlist: ['w'] };
  assert.deepEqual(co.joinDecision(plan, 'a', { allowWaitlist: true }), { action: 'already-in' });
  assert.deepEqual(co.joinDecision(plan, 'w', { allowWaitlist: true }), { action: 'already-waitlisted', position: 1 });
  assert.deepEqual(co.joinDecision(plan, 'n', { allowWaitlist: true }), { action: 'waitlist', position: 2 });
  assert.deepEqual(co.joinDecision(plan, 'n', { allowWaitlist: false }), { action: 'full' });
  assert.deepEqual(co.joinDecision({ maxParticipants: 5, participants: ['a'], waitlist: [] }, 'n', {}), { action: 'join' });
  // People already waiting: no jumping the queue even if a spot is free for a moment.
  assert.deepEqual(co.joinDecision({ maxParticipants: 5, participants: ['a'], waitlist: ['w'] }, 'n', { allowWaitlist: true }),
    { action: 'waitlist', position: 2 });
});

test('nudgeRefusal', () => {
  const plan = { status: 'pending', participants: ['a', 'b', 'c'], votes: ['a'] };
  const base = { plan, members: [], from: 'a', to: 'b', lastNudgeMs: null, nowMs: NOW };
  assert.equal(co.nudgeRefusal(base), null);
  assert.equal(co.nudgeRefusal({ ...base, to: 'a' }), 'invalid');
  assert.equal(co.nudgeRefusal({ ...base, to: 'z' }), 'not-member');
  assert.equal(co.nudgeRefusal({ ...base, from: 'z' }), 'not-member');
  assert.equal(co.nudgeRefusal({ ...base, plan: { ...plan, votes: ['a', 'b'] } }), 'already-voted');
  assert.equal(co.nudgeRefusal({ ...base, plan: { ...plan, status: 'confirmed' } }), 'not-pending');
  assert.equal(co.nudgeRefusal({ ...base, lastNudgeMs: NOW - 23 * H }), 'too-soon');
  assert.equal(co.nudgeRefusal({ ...base, lastNudgeMs: NOW - 25 * H }), null);
  assert.equal(co.nudgeRefusal({ ...base, plan: null }), 'not-found');
  const tp = timePlan({ participants: ['a', 'b'] });
  assert.equal(co.nudgeRefusal({ ...base, plan: tp, members: [{ uid: 'b', availability: ['o1'] }] }), 'already-voted');
  assert.equal(co.nudgeRefusal({ ...base, plan: tp, members: [{ uid: 'b', availability: [] }] }), null);
});

test('oneMoreYesRecipients on a normal plan', () => {
  const plan = { status: 'pending', requiredVotes: 3, participants: ['a', 'b', 'c', 'd'], votes: ['a', 'b'] };
  assert.deepEqual(co.oneMoreYesRecipients(plan, [], NOW), ['c', 'd']);
  assert.deepEqual(co.oneMoreYesRecipients({ ...plan, oneMoreYesSent: true }, [], NOW), []);
  assert.deepEqual(co.oneMoreYesRecipients({ ...plan, votes: ['a'] }, [], NOW), []);
  assert.deepEqual(co.oneMoreYesRecipients({ ...plan, status: 'confirmed' }, [], NOW), []);
});

test('oneMoreYesRecipients on a find-a-time plan uses the leading option', () => {
  const members = [{ uid: 'a', availability: ['o2'] }, { uid: 'b', availability: ['o1'] }];
  assert.deepEqual(co.oneMoreYesRecipients(timePlan(), members, NOW), ['a', 'c']);
});

test('scheduleChanges keeps startAt in step and resets reminders when the time moves', () => {
  assert.deepEqual(co.scheduleChanges(null, { dateTimestamp: iso(SAT_19) }), { startAtMs: SAT_19 });
  assert.deepEqual(co.scheduleChanges({ dateTimestamp: iso(SAT_19) }, { dateTimestamp: iso(SAT_19), startAt: { toMillis: () => SAT_19 } }), {});
  assert.deepEqual(
    co.scheduleChanges({ dateTimestamp: iso(SAT_19) }, { dateTimestamp: iso(SAT_19 + H), startAt: { toMillis: () => SAT_19 }, reminders: { dayBefore: true } }),
    { startAtMs: SAT_19 + H, resetReminders: true });
  assert.deepEqual(co.scheduleChanges({ status: 'pending' }, { status: 'confirmed' }), { confirmedNow: true });
  assert.deepEqual(co.scheduleChanges({ dateTimestamp: iso(SAT_19) }, { dateTimestamp: null, startAt: { toMillis: () => SAT_19 } }), { startAtMs: null });
});

test('confirmedMessage names the locked time', () => {
  assert.equal(co.confirmedMessage(confirmed({ lockedOptionId: 'o1' })).body, 'It\'s Saturday 19:00. "Sunday 5-a-side" is on!');
  assert.equal(co.confirmedMessage(confirmed()).body, '"Sunday 5-a-side" has enough votes — it\'s confirmed!');
});
```

- [ ] **Step 3: Run to see it fail** — `cd functions && npm test` → FAIL (`Cannot find module '../coordination'`).
- [ ] **Step 4: Implement `functions/coordination.js`**:

```js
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
```

- [ ] **Step 5: Run** — `cd functions && npm test` → all PASS.
- [ ] **Step 6: Commit** — `git add functions/coordination.js functions/test functions/package.json && git commit -m "feat(functions): pure coordination logic for find-a-time, waitlist, nudges, reminders"`.

### Task A2: Push to browsers, per-category opt-outs, guests

**Files:** Modify `functions/index.js` (`pushToUids`).

- [ ] **Step 1:** Replace `pushToUids` with a version that takes `category` and also sends to `private/info.webPushTokens` (data-only web push the site's service worker displays), skips the public-doc requirement for guests (website anonymous users have only `private/info`), honours `notificationPrefs[category] === false` (except `urgent`), and prunes dead web tokens with `arrayRemove`:

```js
const WEB_TOKEN_LIMIT = 5;
const webTokensOf = (p) =>
  (Array.isArray(p.webPushTokens) ? p.webPushTokens.filter((t) => typeof t === 'string' && t) : []).slice(-WEB_TOKEN_LIMIT);

/** Where a tapped browser notification opens on the website. */
function webLinkFor(payload) {
  if (payload.planId) return `/app/event/${payload.planId}`;
  if (payload.type === 'dm' && payload.roomId) return `/app/chat/${payload.roomId}`;
  if (payload.type === 'friend_request' || payload.type === 'friend_accepted') return '/app/friends';
  return '/app';
}

function webPushMessage(token, { title, body, payload, collapseId, urgent }) {
  return {
    token,
    // Data only: the site's service worker (quorum-web public/firebase-messaging-sw.js) shows it.
    data: { ...payload, title: String(title || 'Quorum'), body: String(body || ''), link: webLinkFor(payload), tag: collapseId || '' },
    webpush: { headers: { Urgency: urgent ? 'high' : 'normal', TTL: String(urgent ? 3600 : 86400) } },
  };
}
```

In the loop: compute `d = snap.exists ? snap.data() : {}`; opt-out checks; push every web token into the FCM batch as `{ uid, token, web: true, message }`; then `if (!snap.exists) continue;` before the existing phone logic (phone entries get `web: false`). On send errors `registration-token-not-registered` / `invalid-registration-token`: web → `privateRef(uid).update({ webPushTokens: FieldValue.arrayRemove(token) })`, phone → existing `fcmToken` delete.

- [ ] **Step 2:** `node -e "require('./functions/index.js')"` is not runnable without credentials; instead `cd functions && node --check index.js` → no output.
- [ ] **Step 3: Commit** — `feat(functions): pushes reach browsers; per-category opt-outs; guests`.

### Task A3: Waitlist (join, queue, promote)

**Files:** Modify `functions/index.js`.

- [ ] **Step 1:** `joinPlanByCode` uses `co.joinDecision(plan, uid, { allowWaitlist: !!request.data.allowWaitlist })`: `already-in` → `{ planId, alreadyJoined: true }`; `already-waitlisted`/`waitlist` → `arrayUnion` onto `waitlist` (only for `waitlist`) and return `{ planId, waitlisted: true, position }`; `join` → existing `participants` arrayUnion; `full` → `HttpsError('resource-exhausted', 'This plan is full.')` (old clients keep their old behaviour).
- [ ] **Step 2:** Add `joinWaitlist({ planId })` (public plans; private plans need the invite code → `permission-denied` "Use the invite link to join this plan."): same decision with `allowWaitlist: true`; `join` adds to participants and returns `{ joined: true }`. Add `leaveWaitlist({ planId })`: `arrayRemove(uid)` from `waitlist`.
- [ ] **Step 3:** In `onPlanUpdate`, when `after.waitlist` is non-empty and `co.spotsLeft(after) > 0`, run a transaction: re-read, `co.promotions(plan)`, `update({ participants: arrayUnion(...promote), waitlist })`; push each promoted uid "A spot opened up" / `You're in for "${title}"!` (`type: 'waitlist_promoted'`, `category: 'waitlist'`). The existing join notification then tells the host.
- [ ] **Step 4:** `node --check functions/index.js`; commit `feat(functions): waitlist — queue when full, auto-promote when a spot opens`.

### Task A4: Find a time (tally, lock, host lock) + schedule bookkeeping

**Files:** Modify `functions/index.js`.

- [ ] **Step 1:** Add `onPlanMemberWritten = onDocumentWritten('plans/{planId}/members/{memberId}')`: return early unless `availability` changed (on-my-way writes every ~30 s must stay cheap). Transaction: read plan; skip unless `co.isTimeUnlocked(plan)`; read `members` collection in the transaction; `co.timeTallyUpdate`; when it locks, add `startAt: Timestamp.fromMillis(start)` and `confirmedAt: Timestamp.fromMillis(now)`; when it doesn't, compute `co.oneMoreYesRecipients({ ...plan, ...fields }, members, now)` and set `oneMoreYesSent: true` in the same write if any. After commit, send "1 more yes" (see A5's `sendOneMoreYes`).
- [ ] **Step 2:** Add callable `lockPlanTime({ planId, optionId })`: creator or `admins` only (`permission-denied` "Only the host can lock a time."); must be find-a-time, not locked, option exists and is in the future ("That time has passed."); transaction writes `{ timeOptions: tallied, ...co.lockFields(plan, option, voters), startAt, confirmedAt }`.
- [ ] **Step 3:** `onPlanUpdate`: the confirm push uses `co.confirmedMessage(after)`; then apply `co.scheduleChanges(before, after)` as one `update`: `startAt` (Timestamp or `FieldValue.delete()`), `reminders: FieldValue.delete()` on reset, `confirmedAt: serverTimestamp()`. `onPlanCreate`: set `startAt` when the plan starts with a date.
- [ ] **Step 4:** `node --check`; commit `feat(functions): find a time — tally, first-to-quorum lock, host lock`.

### Task A5: Nudges and "1 more yes"

**Files:** Modify `functions/index.js`.

- [ ] **Step 1:** `sendOneMoreYes(planId, plan, uids)` → push `"${title} needs 1 more yes!"`, body "One more and it's on. Are you in?", `type: 'one_more_yes'`, `category: 'oneMoreYes'`, collapse `plan-${planId}`.
- [ ] **Step 2:** In `onPlanUpdate`, for normal plans whose `votes` changed and `!after.oneMoreYesSent`: transaction re-reads, `co.oneMoreYesRecipients(plan, [], now)`, sets `oneMoreYesSent: true` when non-empty; send after commit.
- [ ] **Step 3:** Callable `nudgeFriend({ planId, toUid })`: transaction reads plan, `nudges/{planId}__{from}__{to}`, and (unlocked time plans) members; `co.nudgeRefusal` → HttpsError map:
  `not-found`→`not-found` "Plan not found.", `invalid`→`invalid-argument` "Pick someone to nudge.",
  `not-member`→`permission-denied` "You can only nudge people in this plan.",
  `not-pending`→`failed-precondition` "This plan is already decided.",
  `already-voted`→`failed-precondition` "They've already answered.",
  `too-soon`→`resource-exhausted` "You already nudged them today.";
  writes `{ planId, from, to, at }`; push to `toUid`: title `"${name} is waiting on you"`, body `Are you in for "${title}"?`, `type: 'nudge'`, `category: 'nudges'`.
- [ ] **Step 4:** `node --check`; commit `feat(functions): nudges (once a day) and "1 more yes"`.

### Task A6: Reminders scheduler, index, backfill

**Files:** Modify `functions/index.js`, `firestore.indexes.json`; create `scripts/backfill-plan-startAt.mjs`.

- [ ] **Step 1:** `exports.sendPlanReminders = onSchedule('every 15 minutes', …)`: query `plans` where `status == 'confirmed'`, `startAt > now`, `startAt <= now + 31h`; for each `co.dueReminders(plan, now)` kind, claim it in a transaction (`reminders.<kind>: true`, only if still due) then push `co.reminderMessage` to `co.reminderRecipients(plan)` with `category: 'reminders'`, collapse `remind-${id}`.
- [ ] **Step 2:** Index: `{ collectionGroup: 'plans', queryScope: 'COLLECTION', fields: [{ fieldPath: 'status', order: 'ASCENDING' }, { fieldPath: 'startAt', order: 'ASCENDING' }] }`.
- [ ] **Step 3:** Backfill script (same ADC pattern as `scripts/migrate-private-fields.mjs`, dry run unless `--apply`): every plan with a parseable `dateTimestamp` and no matching `startAt` gets `startAt`.
- [ ] **Step 4:** Commit `feat(functions): server reminders — 18:00 the day before and 2 hours before`.

### Task A7: Firestore rules + tests

**Files:** Modify `firestore.rules`, `rules-test/test.js`.

- [ ] **Step 1: Rules** (inside `match /plans/{planId}`):

```
// Fields only Cloud Functions write (find a time, waitlist, reminders).
function serverOnlyKeys() {
  return ['waitlist', 'timeOptions', 'lockedOptionId', 'timeZone', 'reminders', 'oneMoreYesSent', 'startAt', 'confirmedAt'];
}
// A find-a-time plan before its time locks: the server owns votes and status.
function timeUnlocked() {
  return existing().get('timeOptions', null) != null && existing().get('lockedOptionId', null) == null;
}
function isWaitlisted() { return uid() in existing().get('waitlist', []); }
function cap() { return existing().get('maxParticipants', null); }
function hasRoom() { return cap() == null || cap() == 0 || existing().participants.size() < cap(); }
function validTimeOptions(d) {
  return d.get('timeOptions', null) == null
    || (d.timeOptions is list && d.timeOptions.size() >= 2 && d.timeOptions.size() <= 5 && d.status == 'pending');
}
```

- read: add `|| isWaitlisted()`.
- create: add `&& !incoming().keys().hasAny(['waitlist', 'lockedOptionId', 'reminders', 'oneMoreYesSent', 'startAt', 'confirmedAt']) && validTimeOptions(incoming())`.
- update 1 (creator): add `&& !changedKeys().hasAny(serverOnlyKeys()) && !(timeUnlocked() && changedKeys().hasAny(['date', 'dateTimestamp']))`.
- update 2 (vote) and 3 (confirm): add `&& !timeUnlocked()`.
- update 4 (public self-join): add `&& hasRoom() && existing().get('waitlist', []).size() == 0` and votes only `(!changedKeys().hasAny(['votes']) || (votesSelfToggle() && !timeUnlocked()))`.
- New `match /members/{memberId}`: read for participants/creator; create/update only own doc, only while a participant, shape-checked (`availability` list ≤5, `plusOnes` int 0–5, `onMyWay` null or `{mode in drive|walk|transit, lat, lng, …}`, `updatedAt == request.time`); delete own.

- [ ] **Step 2: Tests** — seed `timeplan` (private, alice+bob, 2 options, unlocked), `lockedtime` (locked), `fullpub` (public, max 2, alice+bob), `queuepub` (public, max 3, alice+bob, waitlist [dave]), `waitpriv` (private, alice, waitlist [dave]); assert:
  bob writes own member doc ✓; bob writes alice's ✗; carol (outsider) writes own ✗; bad key / `plusOnes: 9` / bad mode ✗;
  bob lists members ✓, carol ✗; bob votes on `timeplan` ✗, on `lockedtime` ✓; bob confirms `timeplan` ✗;
  alice edits `waitlist`/`lockedOptionId`/`timeOptions`/`reminders` ✗, title ✓, `dateTimestamp` on `timeplan` ✗;
  carol self-joins `fullpub` ✗ and `queuepub` ✗; dave reads `waitpriv` ✓, carol ✗; dave reads `waitpriv` chat ✗;
  create with `waitlist` ✗, with 1 time option ✗, with 2 options pending ✓.
- [ ] **Step 3:** `npm run test:rules` → all PASS (old + new). Commit `feat(rules): member records, waitlist reads, server-only coordination fields`.

### Task A8: Emulator end-to-end

**Files:** Create `functions/test/integration/coordination.int.test.js`; add `functions/.secret.local` to `.gitignore`.

- [ ] **Step 1:** Test (node:test + firebase-admin against `FIRESTORE_EMULATOR_HOST`, project `demo-quorum`): (1) create a find-a-time plan (required 2, participants a,b,c), write members a and b ticking `o1`, poll ≤20 s until `status == 'confirmed'`, `lockedOptionId == 'o1'`, `votes` = [a,b], `startAt` set; (2) plan max 2 with a,b + waitlist [c]; remove b; poll until participants contain c and waitlist is empty.
- [ ] **Step 2:** Run: `firebase emulators:exec --project demo-quorum --only firestore,functions "node --test functions/test/integration/"` → PASS. Commit `test(functions): emulator end-to-end for lock and waitlist promotion`.

---

## Part B — App

### Task B1: Client core helpers (pure, tested)

**Files:** Create `lib/coordinationCore.ts`, `__tests__/coordinationCore.test.ts`.

Exports: `TravelMode = 'drive'|'walk'|'transit'`; `TimeOption`, `PlanMember`, `Trip` types;
`MIN_TIME_OPTIONS = 2`, `MAX_TIME_OPTIONS = 5`, `MAX_PLUS_ONES = 5`, `ARRIVED_KM = 0.1`,
`TRIP_MAX_AFTER_START_MS = 3h`, `ON_MY_WAY_FROM_MS = 3h` (button shows from 3 h before start);
`isFindATime(plan)`, `isTimeUnlocked(plan)`, `newOptionId()`, `optionLabel(iso)` → "Sat 17 Oct · 19:00",
`validateTimeOptions(dates, now)` → error | null ("Add at least 2 times", "Times must be in the future",
"Two options have the same time"), `leadingOptionId(options, now)`, `waitlistPosition(plan, uid)`,
`isFull(plan)`, `guestCount(members, participants)`, `etaMinutes(km, mode)` (road = km×1.3; walk 4.8 km/h,
drive 28 km/h + 3 min, transit 18 km/h + 8 min; min 1), `hasArrived(km)`, `tripOver(startMs, now)`,
`onMyWayAvailable(plan, uid, now)`, `canNudge(plan, members, me, them, nudgedToday)`,
`deviceTimeZone()`, `calendarDetails(plan, link)` → `{ title, startDate, endDate (+2 h), location, notes }`,
`planLink(id)` → `https://quorums.co.za/app/event/${id}`.

- [ ] Write tests first for every function above (labels, validation, ETA numbers e.g. 10 km drive = 31 min,
  walk 1 km = 16 min, transit 10 km = 51 min; waitlist positions; guest totals; nudge rules; calendar details);
  run `npx jest __tests__/coordinationCore.test.ts` → fail; implement; pass; commit.

### Task B2: Firebase wrappers

**Files:** Create `lib/coordination.ts`: `subscribeMembers(planId, cb)`, `setAvailability(planId, uid, ids)`,
`setPlusOnes(planId, uid, n)`, `clearMember(planId, uid)`, `lockPlanTime`, `nudgeFriend`, `joinWaitlist`,
`leaveWaitlist`, `joinByCode(code)` (with `allowWaitlist: true`). Member writes use
`setDoc(..., { merge: true })` with `updatedAt: serverTimestamp()`. Commit.

### Task B3: Create plan — "Find a time"

**Files:** Create `components/create-plan/TimeOptionsEditor.tsx`; modify `app/create-plan.tsx`.

- "When" section gets a two-way switch: **One time** / **Find a time**. Find a time shows the editor: list of
  options (date + time pickers per row, remove ×), "Add another time" up to 5, helper "Friends tick every
  time they can make. The first time that reaches the quorum locks in."
- Create writes `timeOptions` (sorted by start, `count: 0`), `timeZone: deviceTimeZone()`,
  `date: 'Finding a time'`, `dateTimestamp: null`, `votes: []`; then writes the creator's member doc with
  every option ticked. Validation via `validateTimeOptions`. Commit.

### Task B4: Plan detail — time options card

**Files:** Create `components/plan-detail/TimeOptionsCard.tsx`; modify `app/plan-detail.tsx`.

- Props: `{ plan, uid, members, isHost, names, avatars, onToggle(optionId), onLock(optionId), busy }`.
- Shows each option: label, "{count} of {required} needed", up to 5 avatars of who can make it, a tick box for
  me (participants only; non-participants see "Join to pick times"), leading option highlighted ("Leading"),
  past options dimmed. Host sees **Lock this time** on each future option (confirm via Alert).
  Locked: card disappears; the normal quorum card shows with "Locked: Saturday 19:00".
- In `plan-detail.tsx`: subscribe members; render this card instead of the vote card when
  `isTimeUnlocked(plan)`; remove the client-side local reminder scheduling in `handleVote` (server sends
  reminders now). Commit.

### Task B5: Waitlist UI

**Files:** Create `components/plan-detail/WaitlistCard.tsx`; modify `app/plan-detail.tsx`,
`app/(tabs)/discover.tsx`, `app/join/[code].tsx`.

- Plan detail: waitlisted viewer sees "You're #N on the waitlist" + "We'll move you in automatically when a
  spot opens." + **Leave waitlist**. A non-participant viewing a full public plan sees **Join waitlist**.
  Participants header shows "Waitlist: N".
- Discover: full card button becomes **Join waitlist** (calls `joinWaitlist`); toast "You're #N on the
  waitlist" or "Joined …" when it turned out to have room.
- Join link: `joinByCode` with `allowWaitlist`; waitlisted → plan detail + toast. Leave plan also clears my
  member doc. Commit.

### Task B6: +1s and nudges

**Files:** Create `components/plan-detail/GuestsStepper.tsx`; modify `app/plan-detail.tsx`.

- Stepper (participants): "Bringing anyone?" − [n] + (0–5) writes `plusOnes`.
- Participants title: `Participants (8/10 · +3 guests)`.
- Each participant row (pending plan, not me, not responded): bell button → `nudgeFriend`; success toast
  "Nudged {name}"; `resource-exhausted` → "Already nudged today"; then shows "Nudged" (session state). Commit.

### Task B7: On my way

**Files:** Create `lib/onMyWay.ts`, `components/plan-detail/OnMyWayCard.tsx`,
`components/plan-detail/TravelMap.tsx`; modify `app/plan-detail.tsx`, `app/_layout.tsx`.

- `lib/onMyWay.ts` mirrors `lib/sos.ts`: task `quorum-onmyway-location` (defined at module load, imported by
  `_layout`), Android foreground service ("Sharing your ETA with {plan}"), active trip in AsyncStorage
  (`planId, uid, mode, venue {lat,lng}, startMs`). Each fix: distance → `etaMinutes`; write
  `members/{uid}.onMyWay` (≤ every 20 s or 75 m); on arrival (≤100 m) write `arrived: true, etaMinutes: 0`
  and stop; stop at start + 3 h. `startTrip`, `stopTrip`, `activeTrip()`.
- Card (confirmed, participant, within 3 h before → 3 h after start, venue has lat/lng): mode chips
  (Drive / Walk / Transit), **On my way** / **Stop sharing**; list of travellers "Jabu · about 12 min" /
  "Arrived" / "updated 2 min ago"; mini map (venue + traveller pins, react-native-maps guarded like SosMap);
  note "Your live location is visible to people in this plan until you arrive or stop."
- `_layout`: `plan_reminder_2h` tap → plan detail with `onMyWay=1` (card scrolls into view, mode picker open).
  Commit.

### Task B8: Calendar

**Files:** Create `lib/planCalendar.ts`, `components/plan-detail/CalendarPrompt.tsx`; modify `app/plan-detail.tsx`.

- `addOrUpdatePlanEvent(plan)`: details from `calendarDetails` (venue address, notes with plan link);
  remembers `{ eventId, startMs }` per plan in AsyncStorage; updates the existing event when there is one.
- Prompt card on confirmed plans not yet added (dismissible, remembered): "It's on! Add it to your calendar?"
  [Add] [Not now]. When a stored event's `startMs` differs from the plan: "The time changed. Update your
  calendar?" [Update]. Existing button keeps working (now via the lib). Commit.

### Task B9: Settings + tap routing

**Files:** Modify `app/settings.tsx`, `app/_layout.tsx`.

- Under Notifications (when push is on): switches **Nudges from friends**, **Plan reminders**,
  **Waitlist spots**, **"1 more yes" alerts** → `notificationPrefs.<key>`.
- New push types route to plan detail (they carry `planId`; `plan_reminder_2h` adds `onMyWay=1`). Commit.

---

## Part C — Website

### Task C1: Web core + calendar helpers (tested)

**Files:** Create `src/lib/coordination.ts` (+ `coordination.test.ts`), `src/lib/calendar.ts` (+ `calendar.test.ts`).

- `coordination.ts`: the same pure helpers as B1 that the web needs (types, `isTimeUnlocked`,
  `optionLabel`, `validateTimeOptions`, `leadingOptionId`, `waitlistPosition`, `isFull`, `guestCount`,
  `etaMinutes`, `hasArrived`, `onMyWayAvailable`, `canNudge`) + Firebase wrappers (`subscribeMembers`,
  `setAvailability`, `setPlusOnes`, `clearMember`, callables).
- `calendar.ts`: `googleCalendarUrl(plan, link)` and `buildIcs(plan, link, nowMs)` (RFC 5545, CRLF,
  escaped text, UTC times, 2 h default length, `UID:{planId}@quorums.co.za`); `downloadIcs(plan)`.
- Tests first (vitest), then implement. Commit.

### Task C2: Create form — find a time

**Files:** Create `src/components/TimeOptionsField.tsx`; modify `src/components/PlanForm.tsx`,
`src/lib/plans.ts`, `src/pages/CreatePlan.tsx`.

- Create only (`withExtras`): "One time / Find a time" toggle; Find a time = 2–5 `datetime-local` inputs.
- `createPlan` writes `timeOptions`, `timeZone` (browser zone), `date: 'Finding a time'`,
  `dateTimestamp: null`, `votes: []`, then the creator's member doc (all ticked). Commit.

### Task C3: Event page — time options, waitlist, +1, nudges, lock

**Files:** Create `src/components/TimeOptions.tsx`, `src/components/WaitlistPanel.tsx`; modify
`src/pages/EventDetail.tsx`, `src/components/PlanRoster.tsx`, `src/lib/plans.ts`, `src/pages/Discover.tsx`,
`src/pages/JoinPlan.tsx`.

- Same behaviour and copy as B4–B6, in the site's ink/paper style. The quorum box is replaced by
  `TimeOptions` while unlocked; the "Confirm it →" button is hidden for time plans (server confirms).
- Waitlisted viewer: `WaitlistPanel`; full public plan: **Join waitlist**; Discover full → **Join waitlist**;
  `joinByCode` passes `allowWaitlist: true` and routes waitlisted users to the event with a toast.
- Roster: "+N guests" per person, bell to nudge, my own "+1" stepper. Leaving clears my member doc. Commit.

### Task C4: On my way (web)

**Files:** Create `src/lib/onMyWay.ts`, `src/components/OnMyWay.tsx`; modify `src/pages/EventDetail.tsx`.

- `navigator.geolocation.watchPosition` while the tab is open; same write cadence/arrival/expiry as the app;
  `beforeunload` leaves the last state (others see "updated N min ago"). Card copy as B7 plus "Keep this tab
  open while you travel." Mini maplibre map (positron style) with venue + traveller markers. Commit.

### Task C5: Web push + settings

**Files:** Create `public/firebase-messaging-sw.js`, `src/lib/webPush.ts`, `src/components/PushPrompt.tsx`;
modify `src/pages/Settings.tsx`, `src/pages/EventDetail.tsx`.

- SW: `push` → show `data.title/body`, icon `/icon-192.png`, `tag`, keep `data.link`; `notificationclick` →
  focus an open tab and navigate, else open the link.
- `webPush.ts`: `pushSupported()`, `enableWebPush(uid)` (permission → register SW → `getToken` with the
  SW registration (Firebase's default VAPID key unless `VITE_FIREBASE_VAPID_KEY` is set) → `arrayUnion`
  into `users/{uid}/private/info.webPushTokens`), `disableWebPush(uid)`.
- `PushPrompt`: after a vote/tick/waitlist join, if permission is `default` and not dismissed:
  "Get a heads-up when this locks?" [Turn on] [No thanks].
- Settings: "Browser notifications" on/off + the four category toggles (signed-in users). Commit.

### Task C6: Calendar buttons

**Files:** Create `src/components/CalendarButtons.tsx`; modify `src/pages/EventDetail.tsx`.

- Confirmed plans with a time: **Add to Google Calendar** (new tab) and **Download .ics**. Commit.

---

## Part D — Verify and ship

- [ ] D1: `cd functions && npm test`; `npm run test:rules`; emulator integration; `npx jest`;
  `npx tsc --noEmit`; `npx expo lint`; web `npm test` + `npm run build`. All green.
- [ ] D2: Deploy: `firebase deploy --only firestore:rules,firestore:indexes,functions` (Quorum repo);
  `node scripts/backfill-plan-startAt.mjs --apply`; web `npm run build && firebase deploy --only hosting`.
- [ ] D3: Update the spec (decisions that changed in planning), commit both repos, update memory.
