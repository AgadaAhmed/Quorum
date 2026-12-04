'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const hg = require('../hangouts');

const H = 3600 * 1000;
const D = 24 * H;
const JHB = 'Africa/Johannesburg';
// Thursday 15 Oct 2026, 18:00 in Johannesburg (UTC+2) = 16:00Z.
const THU_18 = Date.UTC(2026, 9, 15, 16, 0);

test('dateKey is the local calendar day', () => {
  assert.equal(hg.dateKey(THU_18, JHB), '2026-10-15');
  assert.equal(hg.dateKey(Date.UTC(2026, 9, 15, 22, 30), JHB), '2026-10-16'); // 00:30 Friday local
});

const free = (uid, from, until, viewers, window = 'tonight') => ({ uid, window, from, until, viewers });

test('free windows overlap only while both are on', () => {
  const a = free('a', THU_18, THU_18 + 5 * H, ['b']);
  const b = free('b', THU_18 + 2 * H, THU_18 + 8 * H, ['a']);
  assert.equal(hg.freeOverlap(a, b, THU_18), true);
  assert.equal(hg.freeOverlap(a, free('c', THU_18 + 5 * H, THU_18 + 9 * H, []), THU_18), false);
  assert.equal(hg.freeOverlap(a, b, THU_18 + 6 * H), false); // a has ended
  assert.equal(hg.isFreeLive(a, THU_18 + 6 * H), false);
});

test('freeMatches needs both people to show each other', () => {
  const me = free('me', THU_18, THU_18 + 5 * H, ['jabu', 'lerato', 'thabo']);
  const others = [
    free('jabu', THU_18, THU_18 + 4 * H, ['me']),
    free('lerato', THU_18, THU_18 + 4 * H, []), // doesn't share with me
    free('sipho', THU_18, THU_18 + 4 * H, ['me']), // I don't share with sipho
    free('thabo', THU_18 + 6 * H, THU_18 + 9 * H, ['me']), // no overlap
  ];
  assert.deepEqual(hg.freeMatches(me, others, THU_18), ['jabu']);
});

test('free-match pushes: two a day, never the same friend twice', () => {
  const day = '2026-10-15';
  assert.deepEqual(hg.freePushAllowance(null, ['a', 'b'], day), ['a', 'b']);
  const log1 = hg.freeLogAfter(null, ['a', 'b'], day);
  assert.deepEqual(log1, { day, count: 1, about: ['a', 'b'] });
  assert.deepEqual(hg.freePushAllowance(log1, ['a', 'c'], day), ['c']);
  const log2 = hg.freeLogAfter(log1, ['c'], day);
  assert.deepEqual(hg.freePushAllowance(log2, ['d'], day), []);
  assert.deepEqual(hg.freePushAllowance(log2, ['a'], '2026-10-16'), ['a']); // a new day
});

test('free-match copy', () => {
  assert.equal(hg.overlapWord({ window: 'weekend' }, { window: 'tonight' }), 'tonight');
  assert.equal(hg.overlapWord({ window: 'weekend' }, { window: 'weekend' }), 'this weekend');
  assert.deepEqual(hg.freeMatchMessage(['Jabu'], 'tonight'), { title: 'Jabu is free tonight too', body: 'Start a plan?' });
  assert.equal(hg.freeMatchMessage(['Jabu', 'Lerato'], 'tonight').title, 'Jabu and Lerato are free tonight too');
  assert.equal(hg.freeMatchMessage(['A', 'B', 'C'], 'this weekend').title, 'A, B and 1 more are free this weekend too');
});

test('weekendWindow: Friday 00:00 to Monday 00:00, local', () => {
  const fri = Date.UTC(2026, 9, 15, 22, 0); // Fri 16 Oct 00:00 JHB
  const mon = Date.UTC(2026, 9, 18, 22, 0); // Mon 19 Oct 00:00 JHB
  assert.deepEqual(hg.weekendWindow(THU_18, JHB), { startMs: fri, endMs: mon });
  assert.deepEqual(hg.weekendWindow(Date.UTC(2026, 9, 17, 10, 0), JHB), { startMs: fri, endMs: mon }); // Saturday
  assert.deepEqual(hg.weekendWindow(Date.UTC(2026, 9, 18, 10, 0), JHB), { startMs: fri, endMs: mon }); // Sunday
  assert.deepEqual(hg.weekendWindow(Date.UTC(2026, 9, 19, 10, 0), JHB), { startMs: fri + 7 * D, endMs: mon + 7 * D }); // Monday
});

test('weekly recipients and their message', () => {
  const users = [
    { uid: 'a' }, { uid: 'busy' }, { uid: 'sent' }, { uid: 'muted', notificationPrefs: { weekly: false } },
    { uid: 'b', notificationPrefs: { votes: false } },
  ];
  assert.deepEqual(hg.weeklyRecipients(users, new Set(['busy']), new Set(['sent'])).map((u) => u.uid), ['a', 'b']);
  const weekend = hg.weekendWindow(THU_18, JHB);
  const docs = [
    free('f1', weekend.startMs + 17 * H, weekend.endMs - 1000, ['a'], 'weekend'),
    free('f2', THU_18, THU_18 + 5 * H, ['a']), // tonight only (Thursday): not the weekend
    free('f3', weekend.startMs, weekend.endMs - 1000, ['someone-else'], 'weekend'),
  ];
  assert.equal(hg.freeFriendCount({ uid: 'a', friends: ['f1', 'f2', 'f3'] }, docs, weekend, THU_18), 1);
  assert.deepEqual(hg.weeklyMessage(3), { title: "What's the weekend plan?", body: '3 friends are free this weekend. Start something?' });
  assert.equal(hg.weeklyMessage(1).body, '1 friend is free this weekend. Start something?');
  assert.equal(hg.weeklyMessage(0).body, "See who's free and pick an idea.");
});

test('ideas: prompt once enough people would go', () => {
  assert.equal(hg.clampThreshold(undefined), 3);
  assert.equal(hg.clampThreshold(1), 2);
  assert.equal(hg.clampThreshold(40), 10);
  const idea = { text: 'Sushi at Kampai', status: 'open', keen: ['a', 'b', 'c'], threshold: 3 };
  assert.equal(hg.ideaPromptDue(idea), true);
  assert.equal(hg.ideaPromptDue({ ...idea, keen: ['a', 'b'] }), false);
  assert.equal(hg.ideaPromptDue({ ...idea, promptedAt: { seconds: 1 } }), false);
  assert.equal(hg.ideaPromptDue({ ...idea, status: 'archived' }), false);
  assert.deepEqual(hg.ideaPromptMessage(idea), { title: '3 of you would go', body: 'Sushi at Kampai — make it a plan?' });
});

test('recurring: next occurrence in the plan time zone', () => {
  assert.deepEqual(hg.parseHm('19:05'), { h: 19, min: 5 });
  assert.equal(hg.parseHm('7pm'), null);
  assert.equal(hg.parseHm('24:00'), null);
  const sun19 = { weekday: 0, time: '19:00', timeZone: JHB };
  // From Thursday 18:00 → Sunday 18 Oct 19:00 JHB = 17:00Z.
  assert.equal(hg.nextOccurrence(sun19, THU_18), Date.UTC(2026, 9, 18, 17, 0));
  // Same day but earlier → today; same day later → next week.
  const thu20 = { weekday: 4, time: '20:00', timeZone: JHB };
  assert.equal(hg.nextOccurrence(thu20, THU_18), Date.UTC(2026, 9, 15, 18, 0));
  const thu17 = { weekday: 4, time: '17:00', timeZone: JHB };
  assert.equal(hg.nextOccurrence(thu17, THU_18), Date.UTC(2026, 9, 22, 15, 0));
  assert.equal(hg.nextOccurrence({ weekday: 9, time: '19:00' }, THU_18), null);
  // Across London's clock change (BST ends Sun 25 Oct 2026): Sunday 10:00 → 10:00Z (GMT).
  const lon = { weekday: 0, time: '10:00', timeZone: 'Europe/London' };
  assert.equal(hg.nextOccurrence(lon, Date.UTC(2026, 9, 19, 12, 0)), Date.UTC(2026, 9, 25, 10, 0));
});

test('recurring: due within the lead time, once per date', () => {
  // Sunday 19:00 is 3 days and 1 hour after Thursday 18:00.
  const rec = { id: 'r1', active: true, weekday: 0, time: '19:00', timeZone: JHB, leadDays: 4 };
  const due = hg.dueOccurrence(rec, THU_18);
  assert.deepEqual(due, { startMs: Date.UTC(2026, 9, 18, 17, 0), dateKey: '2026-10-18' });
  assert.equal(hg.dueOccurrence({ ...rec, lastCreatedFor: '2026-10-18' }, THU_18), null);
  assert.equal(hg.dueOccurrence({ ...rec, leadDays: 3 }, THU_18), null); // just outside 3 days
  assert.deepEqual(hg.dueOccurrence({ ...rec, leadDays: 3 }, THU_18 + 2 * H), due);
  assert.equal(hg.dueOccurrence({ ...rec, active: false }, THU_18), null);
});

test('recurring: the plan it makes', () => {
  const rec = {
    id: 'r1', squadId: 's1', title: 'Sunday 5-a-side', location: 'Zoo Lake', requiredVotes: 6,
    weekday: 0, time: '19:00', timeZone: JHB, createdBy: 'gone',
  };
  const squad = { createdBy: 'cap', members: ['cap', 'a', 'b'] };
  const start = Date.UTC(2026, 9, 18, 17, 0);
  const p = hg.recurringPlanFields(rec, squad, start);
  assert.equal(p.createdBy, 'cap'); // the original creator left the squad
  assert.deepEqual(p.participants, ['cap', 'a', 'b']);
  assert.deepEqual(p.votes, []);
  assert.equal(p.status, 'pending');
  assert.equal(p.isPublic, false);
  assert.equal(p.dateTimestamp, new Date(start).toISOString());
  assert.equal(p.date, 'Sunday, October 18 · 19:00');
  assert.equal(p.requiredVotes, 6);
  assert.equal(p.squadId, 's1');
  assert.equal(p.fromRecurringId, 'r1');
  assert.equal(hg.recurringPlanFields({ ...rec, createdBy: 'a' }, squad, start).createdBy, 'a');
  assert.deepEqual(hg.recurringMessage(p), { title: 'Sunday 5-a-side is on again', body: 'Sunday 19:00. Are you in?' });
});
