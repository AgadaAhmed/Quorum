import { nextFromSaved, pickNextPlan, statusLine, upcomingPlans, whenLine } from '../widgets/nextPlanCore';

const H = 3600_000;
const NOW = new Date(2026, 9, 15, 12, 0).getTime();
const plan = (id: string, startOffsetH: number | null, extra: Record<string, unknown> = {}) => ({
  id, title: id, participants: ['me'], votes: ['me'], requiredVotes: 4, status: 'pending',
  dateTimestamp: startOffsetH == null ? null : new Date(NOW + startOffsetH * H).toISOString(), ...extra,
});

describe('next plan widget', () => {
  it('soonest plan still ahead (or under way), mine, not archived', () => {
    const n = pickNextPlan([plan('later', 50), plan('soon', 5), plan('past', -10), plan('notMine', 1, { participants: ['x'] }),
      plan('archived', 2, { archivedBy: ['me'] }), plan('cancelled', 3, { status: 'cancelled' })], 'me', NOW);
    expect(n?.id).toBe('soon');
    expect(pickNextPlan([plan('now', -1)], 'me', NOW)?.id).toBe('now');
    expect(pickNextPlan([plan('undated', null), plan('past', -10)], 'me', NOW)?.id).toBe('undated');
    expect(pickNextPlan([], 'me', NOW)).toBeNull();
  });

  it('keeps a short list, dated first, and rolls on by itself as plans pass', () => {
    const list = upcomingPlans([plan('undated', null), plan('c', 30), plan('a', 1), plan('b', 5, { status: 'confirmed', votes: ['me', 'x', 'y', 'z'] })], 'me', NOW);
    expect(list.map((n) => n.id)).toEqual(['a', 'b', 'c', 'undated']);
    expect(list[1]).toMatchObject({ votes: 4, needed: 4, on: true });
    expect(nextFromSaved(list, NOW)?.id).toBe('a');
    expect(nextFromSaved(list, NOW + 5 * H)?.id).toBe('b'); // a started 4 h ago: gone
    expect(nextFromSaved(list, NOW + 40 * H)?.id).toBe('undated');
    expect(nextFromSaved(null, NOW)).toBeNull();
    expect(upcomingPlans(Array.from({ length: 9 }, (_, i) => plan(`p${i}`, i + 1)), 'me', NOW)).toHaveLength(5);
  });

  it('countdown and status lines', () => {
    expect(whenLine(NOW + 3 * H, NOW)).toBe('Today 15:00 · in 3 h');
    expect(whenLine(NOW + 30 * 60000, NOW)).toBe('Today 12:30 · in 30 min');
    expect(whenLine(NOW + 50 * H, NOW)).toMatch(/^\w{3} 14:00 · in 2 days$/);
    expect(whenLine(NOW + 26 * H, NOW)).toMatch(/^\w{3} 14:00 · in 1 day$/);
    expect(whenLine(NOW - H, NOW)).toBe('On now');
    expect(whenLine(null, NOW)).toBe('Date to be decided');
    expect(statusLine({ id: 'x', title: 'x', startMs: null, votes: 2, needed: 4, on: false })).toBe('2/4 in');
    expect(statusLine({ id: 'x', title: 'x', startMs: null, votes: 2, needed: 4, on: true })).toBe('It’s on ✓');
  });
});
