import { pickFriendPlans } from '../components/home/shared';

const H = 3600_000;
const NOW = new Date(2026, 10, 4, 12, 0).getTime();
const at = (h: number) => new Date(NOW + h * H).toISOString();
const plan = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, status: 'pending', category: 'Food', participants: ['friend'], dateTimestamp: at(24), ...extra,
});

describe("Friends' Plans row", () => {
  const names = { friend: 'Sam', other: 'Lee' };
  it('shows upcoming public plans a friend is in, with their name', () => {
    expect(pickFriendPlans([plan('a')], 'me', ['friend'], names, NOW)).toEqual([
      { id: 'a', title: 'a', friendName: 'Sam', status: 'pending', category: 'Food' },
    ]);
  });
  it('drops plans that are over (12 h after they started) or cancelled', () => {
    const picks = pickFriendPlans([
      plan('past', { dateTimestamp: at(-48) }),
      plan('pastByStartAt', { dateTimestamp: null, startAt: { seconds: (NOW - 48 * H) / 1000 } }),
      plan('undatedOld', { dateTimestamp: null, createdAt: { seconds: (NOW - 30 * 24 * H) / 1000 } }),
      plan('cancelled', { status: 'cancelled' }),
      plan('justStarted', { dateTimestamp: at(-2) }),
    ], 'me', ['friend'], names, NOW);
    expect(picks.map((p) => p.id)).toEqual(['justStarted']);
  });
  it("skips plans I'm already in and plans no friend is in; max 8", () => {
    const many = Array.from({ length: 12 }, (_, i) => plan(`p${i}`));
    expect(pickFriendPlans([plan('mine', { participants: ['friend', 'me'] }), plan('strangers', { participants: ['x'] })],
      'me', ['friend'], names, NOW)).toEqual([]);
    expect(pickFriendPlans(many, 'me', ['friend'], names, NOW)).toHaveLength(8);
  });
});
