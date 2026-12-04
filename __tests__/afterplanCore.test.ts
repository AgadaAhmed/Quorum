import {
  askHappenedVisible, attendees, doItAgain, chipInGoing, chipInShare, formatRand, paidStatus, squadStatsLabel, statsFromDoc,
} from '../lib/afterplanCore';
import type { PlanMember } from '../lib/coordinationCore';

const H = 3600_000;
const NOW = Date.UTC(2026, 9, 14, 10, 0);
const m = (uid: string, extra: Partial<PlanMember> = {}): PlanMember => ({ uid, availability: [], plusOnes: 0, onMyWay: null, ...extra });

describe('did it happen?', () => {
  const plan = { status: 'confirmed', participants: ['a', 'b'], votes: ['a'], dateTimestamp: new Date(NOW - 2 * H).toISOString() };

  it('asks people in a confirmed plan from an hour after the start, for a week', () => {
    expect(askHappenedVisible(plan, 'a', [], NOW)).toBe(true);
    expect(askHappenedVisible({ ...plan, dateTimestamp: new Date(NOW - 0.5 * H).toISOString() }, 'a', [], NOW)).toBe(false);
    expect(askHappenedVisible({ ...plan, dateTimestamp: new Date(NOW - 8 * 24 * H).toISOString() }, 'a', [], NOW)).toBe(false);
    expect(askHappenedVisible(plan, 'stranger', [], NOW)).toBe(false);
    expect(askHappenedVisible({ ...plan, status: 'pending' }, 'a', [], NOW)).toBe(false);
    expect(askHappenedVisible(plan, 'a', [m('a', { happened: true })], NOW)).toBe(false); // already answered
  });

  it('counts who was there', () => {
    const happened = { ...plan, happened: 'yes' as const, votes: ['a', 'c'], participants: ['a', 'b', 'c'] };
    expect(attendees(happened, [m('b', { happened: true }), m('c', { happened: false })]).sort()).toEqual(['a', 'b']);
    expect(attendees({ ...happened, happened: 'no' as const }, [])).toEqual([]);
  });
});

describe('chip in', () => {
  const plan = {
    createdBy: 'h', participants: ['h', 'a', 'b', 'c'], votes: ['h', 'a', 'b'],
    chipIn: { amount: 900, mode: 'split' as const, payTo: 'PayShap' }, chipInConfirmed: { b: true },
  };
  it('who is going and their share', () => {
    expect(chipInGoing(plan)).toEqual(['h', 'a', 'b']);
    expect(chipInShare(plan.chipIn, 3)).toBe(300);
    expect(chipInShare({ amount: 100, mode: 'split' }, 3)).toBe(33.34);
    expect(chipInShare({ amount: 150, mode: 'each' }, 9)).toBe(150);
    expect(formatRand(33.34)).toBe('R33.34');
    expect(formatRand(150)).toBe('R150');
  });
  it('payment status per person', () => {
    const members = [m('a', { paid: true })];
    expect(paidStatus(plan, members, 'h')).toBe('host');
    expect(paidStatus(plan, members, 'a')).toBe('paid');
    expect(paidStatus(plan, members, 'b')).toBe('confirmed');
    expect(paidStatus(plan, members, 'c')).toBe('unpaid');
  });
});

describe('stats', () => {
  it('parses stats and labels a squad streak', () => {
    expect(statsFromDoc({ happened: 4, thisYear: 3, weekStreak: 2, bestWeekStreak: 5 }))
      .toEqual({ happened: 4, thisYear: 3, weekStreak: 2, bestWeekStreak: 5 });
    expect(statsFromDoc(undefined)).toEqual({ happened: 0, thisYear: 0, weekStreak: 0, bestWeekStreak: 0 });
    expect(squadStatsLabel({ happened: 14, streak: 6 })).toBe('🔥 6 in a row · 14 happened');
    expect(squadStatsLabel({ happened: 2, streak: 1 })).toBe('2 happened');
    expect(squadStatsLabel(undefined)).toBeNull();
  });
});

describe('do it again', () => {
  const plan = {
    title: 'Braai', participants: ['me', 'a', 'b'], squadId: 's1', category: 'Food',
    dateTimestamp: new Date(NOW - 2 * H).toISOString(), place: { placeId: 'p1', name: 'Zoo Lake', lat: -26.15, lng: 28.03 },
  };
  it('same people, place and squad, same time next week', () => {
    const again = doItAgain(plan, 'me', NOW);
    expect(again.invite).toEqual(['a', 'b']);
    expect(again.squadId).toBe('s1');
    expect(again.place).toEqual({ name: 'Zoo Lake', lat: -26.15, lng: 28.03, placeId: 'p1' });
    expect(again.category).toBe('Food');
    expect(again.when?.getTime()).toBe(NOW - 2 * H + 7 * 24 * H);
  });
  it('skips weeks already past, and copes without a date or coordinates', () => {
    const old = doItAgain({ ...plan, dateTimestamp: new Date(NOW - 20 * 24 * H).toISOString() }, 'me', NOW);
    expect(old.when?.getTime()).toBe(NOW - 20 * 24 * H + 21 * 24 * H);
    const bare = doItAgain({ title: 'x', participants: ['me'], place: { name: 'Somewhere' } }, 'me', NOW);
    expect(bare.when).toBeNull();
    expect(bare.place).toBeNull();
    expect(bare.invite).toEqual([]);
  });
});
