import { awaitingMe, rsvpCounts, rsvpOf, rsvpOps } from '../lib/rsvpCore';

const H = 3600_000;
const NOW = new Date(2026, 10, 3, 12, 0).getTime();
const plan = (extra: Record<string, unknown> = {}) => ({
  id: 'p', title: 'p', participants: ['me', 'a', 'b', 'c'], votes: ['a'], declines: ['b'],
  requiredVotes: 3, status: 'pending', dateTimestamp: new Date(NOW + 24 * H).toISOString(), ...extra,
});

describe('rsvpOf', () => {
  it('reads in / out / waiting', () => {
    expect(rsvpOf(plan(), 'a')).toBe('in');
    expect(rsvpOf(plan(), 'b')).toBe('out');
    expect(rsvpOf(plan(), 'me')).toBe('waiting');
    expect(rsvpOf({ votes: null, declines: undefined }, 'me')).toBe('waiting');
  });
  it('a vote wins if both somehow hold you', () => {
    expect(rsvpOf({ votes: ['me'], declines: ['me'] }, 'me')).toBe('in');
  });
});

describe('rsvpCounts', () => {
  it('counts in, out, waiting and how many more are needed', () => {
    expect(rsvpCounts(plan())).toEqual({ in: 1, out: 1, waiting: 2, required: 3, needed: 2 });
  });
  it('waiting only counts participants; needed never goes below 0', () => {
    const c = rsvpCounts(plan({ votes: ['a', 'x', 'y', 'z'], declines: [] }));
    expect(c.waiting).toBe(3);
    expect(c.needed).toBe(0);
  });
  it('defaults requiredVotes to 3', () => {
    expect(rsvpCounts({ participants: [], votes: [], requiredVotes: undefined }).required).toBe(3);
  });
});

describe('rsvpOps', () => {
  it('in from waiting adds a vote only', () => {
    expect(rsvpOps('waiting', 'in')).toEqual({ votes: 'add' });
  });
  it('in from out swaps lists', () => {
    expect(rsvpOps('out', 'in')).toEqual({ votes: 'add', declines: 'remove' });
  });
  it('tapping your current choice clears it', () => {
    expect(rsvpOps('in', 'in')).toEqual({ votes: 'remove' });
    expect(rsvpOps('out', 'out')).toEqual({ declines: 'remove' });
  });
  it('out from in swaps lists', () => {
    expect(rsvpOps('in', 'out')).toEqual({ votes: 'remove', declines: 'add' });
  });
  it('out from waiting adds a decline only', () => {
    expect(rsvpOps('waiting', 'out')).toEqual({ declines: 'add' });
  });
});

describe('awaitingMe', () => {
  it('plans I am in but have not answered, soonest first, max 3', () => {
    const list = awaitingMe([
      plan({ id: 'later', dateTimestamp: new Date(NOW + 48 * H).toISOString() }),
      plan({ id: 'soon', dateTimestamp: new Date(NOW + 2 * H).toISOString() }),
      plan({ id: 'voted', votes: ['me'] }),
      plan({ id: 'declined', declines: ['me'] }),
      plan({ id: 'notMine', participants: ['a'] }),
      plan({ id: 'archived', archivedBy: ['me'] }),
      plan({ id: 'past', dateTimestamp: new Date(NOW - 48 * H).toISOString() }),
      plan({ id: 'cancelled', status: 'cancelled' }),
      plan({ id: 'findTime', timeOptions: [{ id: 'x' }, { id: 'y' }] }),
      plan({ id: 'undated', dateTimestamp: null }),
      plan({ id: 'fourth', dateTimestamp: new Date(NOW + 30 * H).toISOString() }),
    ], 'me', NOW);
    expect(list.map((p) => p.id)).toEqual(['soon', 'fourth', 'later']);
  });
  it('a locked find-a-time plan is fair game', () => {
    const list = awaitingMe([plan({ id: 'locked', timeOptions: [{ id: 'x' }, { id: 'y' }], lockedOptionId: 'x' })], 'me', NOW);
    expect(list.map((p) => p.id)).toEqual(['locked']);
  });
});
