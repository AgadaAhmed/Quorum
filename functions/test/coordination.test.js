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

test('no "1 more yes" while the host is the only yes (e.g. their own ticks at creation)', () => {
  const hostOnly = [{ uid: 'h', availability: ['o1', 'o2'] }];
  assert.deepEqual(co.oneMoreYesRecipients(timePlan({ createdBy: 'h', participants: ['h', 'b', 'c'] }), hostOnly, NOW), []);
  const plan = { status: 'pending', createdBy: 'h', requiredVotes: 2, participants: ['h', 'b'], votes: ['h'] };
  assert.deepEqual(co.oneMoreYesRecipients(plan, [], NOW), []);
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
