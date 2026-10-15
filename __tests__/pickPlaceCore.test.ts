import { leftToSwipe, pickNeeded, pickRanking, pickTally, type PickOption } from '../lib/pickPlaceCore';
import type { PlanMember } from '../lib/coordinationCore';

const m = (uid: string, swipes?: Record<string, boolean>): PlanMember => ({ uid, availability: [], plusOnes: 0, onMyWay: null, swipes });
const options: PickOption[] = ['x', 'y', 'z'].map((id) => ({ placeId: id, name: id, lat: 0, lng: 0 }));

describe('pick a place together', () => {
  it('yeses needed', () => {
    expect(pickNeeded({ participants: ['a'], requiredVotes: 5 })).toBe(1);
    expect(pickNeeded({ participants: ['a', 'b', 'c'], requiredVotes: 5 })).toBe(3);
    expect(pickNeeded({ participants: ['a', 'b', 'c', 'd'], requiredVotes: 1 })).toBe(2);
  });
  it('tallies swipes from people in the plan', () => {
    const members = [m('a', { x: true, y: true }), m('b', { x: false, y: true, z: true }), m('gone', { x: true }), m('d')];
    expect(pickTally(options, members, ['a', 'b', 'd'])).toEqual({ counts: { x: 1, y: 2, z: 1 }, swiped: 2 });
    expect(pickRanking(options, { x: 1, y: 2, z: 1 }).map((r) => r.o.placeId)).toEqual(['y', 'x', 'z']);
  });
  it('what I have left to swipe', () => {
    expect(leftToSwipe(options, { x: false }).map((o) => o.placeId)).toEqual(['y', 'z']);
    expect(leftToSwipe(options, undefined)).toHaveLength(3);
  });
});
