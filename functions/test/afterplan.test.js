'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ap = require('../afterplan');

const H = 3600 * 1000;
const D = 24 * H;
const JHB = 'Africa/Johannesburg';
// Wednesday 14 Oct 2026, 12:00 JHB.
const NOW = Date.UTC(2026, 9, 14, 10, 0);

test('outcome: most answers win, ties count as happened', () => {
  const p = ['a', 'b', 'c', 'd'];
  assert.deepEqual(ap.happenedOutcome([], p), { outcome: null, yes: 0, no: 0 });
  assert.deepEqual(ap.happenedOutcome([{ uid: 'a', happened: true }], p), { outcome: 'yes', yes: 1, no: 0 });
  assert.deepEqual(ap.happenedOutcome([{ uid: 'a', happened: true }, { uid: 'b', happened: false }], p), { outcome: 'yes', yes: 1, no: 1 });
  assert.deepEqual(ap.happenedOutcome([{ uid: 'a', happened: false }, { uid: 'b', happened: false }, { uid: 'c', happened: true }], p),
    { outcome: 'no', yes: 1, no: 2 });
  // People who left don't count; no answer doesn't count.
  assert.deepEqual(ap.happenedOutcome([{ uid: 'gone', happened: false }, { uid: 'a' }], p), { outcome: null, yes: 0, no: 0 });
});

test('ask "did it happen?" 2–24 hours after the start, once', () => {
  const plan = { status: 'confirmed', dateTimestamp: new Date(NOW - 3 * H).toISOString() };
  assert.equal(ap.recapAskDue(plan, NOW), true);
  assert.equal(ap.recapAskDue({ ...plan, dateTimestamp: new Date(NOW - 1 * H).toISOString() }, NOW), false);
  assert.equal(ap.recapAskDue({ ...plan, dateTimestamp: new Date(NOW - 25 * H).toISOString() }, NOW), false);
  assert.equal(ap.recapAskDue({ ...plan, happenedAskedAt: { seconds: 1 } }, NOW), false);
  assert.equal(ap.recapAskDue({ ...plan, status: 'pending' }, NOW), false);
  assert.equal(ap.recapAskDue({ ...plan, happened: 'yes' }, NOW), false);
});

test('attended: in it, said yes or that it happened, and it happened', () => {
  const plan = { happened: 'yes', participants: ['a', 'b', 'c'], votes: ['a'] };
  assert.equal(ap.attended(plan, null, 'a'), true);
  assert.equal(ap.attended(plan, { happened: true }, 'b'), true);
  assert.equal(ap.attended(plan, null, 'b'), false);
  assert.equal(ap.attended(plan, { happened: false }, 'a'), false); // said they weren't there
  assert.equal(ap.attended({ ...plan, happened: 'no' }, null, 'a'), false);
  assert.equal(ap.attended(plan, null, 'outsider'), false);
});

test('weeks run Monday to Sunday in the zone', () => {
  const mon = ap.weekIndex(Date.UTC(2026, 9, 12, 10, 0), JHB); // Mon 12 Oct
  assert.equal(ap.weekIndex(Date.UTC(2026, 9, 18, 21, 0), JHB), mon); // Sun 18 Oct 23:00 local
  assert.equal(ap.weekIndex(Date.UTC(2026, 9, 18, 22, 30), JHB), mon + 1); // Mon 19 Oct 00:30 local
});

test('week streak counts back from this week or last', () => {
  const w = ap.weekIndex(NOW, JHB);
  assert.deepEqual(ap.weekStreak([w, w - 1, w - 2, w - 5], NOW, JHB), { streak: 3, best: 3 });
  assert.deepEqual(ap.weekStreak([w - 1, w - 2], NOW, JHB), { streak: 2, best: 2 }); // not yet this week
  assert.deepEqual(ap.weekStreak([w - 2, w - 3, w - 4, w - 5], NOW, JHB), { streak: 0, best: 4 });
  assert.deepEqual(ap.weekStreak([], NOW, JHB), { streak: 0, best: 0 });
});

test('squad streak: unanswered plans skipped, "didn\'t happen" breaks it', () => {
  const plans = [
    { startMs: 1, happened: 'yes' },
    { startMs: 2, happened: 'yes' },
    { startMs: 3, happened: 'no' },
    { startMs: 4, happened: 'yes' },
    { startMs: 5, happened: null },
    { startMs: 6, happened: 'yes' },
  ];
  assert.deepEqual(ap.squadStreak(plans), { happened: 4, streak: 2, bestStreak: 2, lastHappenedMs: 6 });
  assert.deepEqual(ap.squadStreak([{ startMs: 1, happened: 'no' }]), { happened: 0, streak: 0, bestStreak: 0, lastHappenedMs: null });
});

test('streak milestones', () => {
  assert.equal(ap.streakMilestone(2, 3), 3);
  assert.equal(ap.streakMilestone(3, 4), null);
  assert.equal(ap.streakMilestone(4, 5), 5);
  assert.equal(ap.streakMilestone(9, 10), 10);
  assert.equal(ap.streakMilestone(5, 5), null);
});

test('chip in: who is going, shares, who still owes', () => {
  const plan = { createdBy: 'h', participants: ['h', 'a', 'b', 'c'], votes: ['h', 'a', 'b'], chipIn: { amount: 900, mode: 'split' }, chipInConfirmed: { b: true } };
  assert.deepEqual(ap.chipInGoing(plan), ['h', 'a', 'b']);
  assert.deepEqual(ap.chipInGoing({ ...plan, votes: [] }), ['h', 'a', 'b', 'c']);
  assert.equal(ap.chipInShare(plan.chipIn, 3), 300);
  assert.equal(ap.chipInShare({ amount: 100, mode: 'split' }, 3), 33.34);
  assert.equal(ap.chipInShare({ amount: 150, mode: 'each' }, 7), 150);
  assert.deepEqual(ap.chipInUnpaid(plan, [{ uid: 'a', paid: false }]), ['a']); // host and confirmed b excluded
  assert.deepEqual(ap.chipInUnpaid(plan, [{ uid: 'a', paid: true }]), []);
  assert.equal(ap.formatRand(150), 'R150');
  assert.equal(ap.formatRand(33.34), 'R33.34');
});

test('copy', () => {
  const plan = { title: 'Braai' };
  assert.deepEqual(ap.didItHappenMessage(plan), { title: 'Did Braai happen?', body: 'Tap to say, and add your photos.' });
  assert.deepEqual(ap.happenedMessage(plan, 'Kea'), { title: 'Braai happened 🎉', body: 'Kea says it happened. Add your photos?' });
  assert.deepEqual(ap.albumMessage(plan, 'Kea'), { title: 'Braai', body: 'Kea added a photo' });
  assert.deepEqual(ap.albumMessage(plan, 'Kea', 3), { title: 'Braai', body: 'Kea added 3 photos' });
  assert.deepEqual(ap.streakMessage('5-a-side', 5), { title: '🔥 5 in a row for 5-a-side!', body: 'Keep it going. What’s next?' });
  assert.deepEqual(ap.chipInSetMessage(plan, 'Kea', 150), { title: 'Chip in for Braai', body: 'R150 each. Pay Kea directly.' });
  assert.deepEqual(ap.chipInReminderMessage(plan, 'Kea', 150), { title: 'Reminder: chip in for Braai', body: 'R150 to Kea. Tap for how to pay.' });
});
