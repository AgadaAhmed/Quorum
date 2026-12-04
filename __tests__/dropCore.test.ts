import { countdown, dropHeading, dropPhase, dropTiming, sortForDrop } from '../lib/dropCore';

const SENT = new Date(2026, 9, 17, 21, 47).getTime();
const S = 1000;
const M = 60 * S;

describe('moment drop', () => {
  it('two minutes live, then a late half hour, then gone', () => {
    expect(dropPhase(SENT, SENT + 17 * S)).toEqual({ phase: 'live', secondsLeft: 103 });
    expect(dropPhase(SENT, SENT + 2 * M + 1)).toEqual({ phase: 'late', minutesAgo: 2 });
    expect(dropPhase(SENT, SENT + 12 * M)).toEqual({ phase: 'late', minutesAgo: 12 });
    expect(dropPhase(SENT, SENT + 31 * M)).toBeNull();
    expect(dropPhase(null, SENT)).toBeNull();
    expect(dropPhase(SENT, SENT - S)).toBeNull();
  });
  it('on time or late', () => {
    expect(dropTiming(SENT + 90 * S, SENT)).toBe('onTime');
    expect(dropTiming(SENT + 5 * M, SENT)).toBe('late');
    expect(dropTiming(undefined, SENT)).toBeNull();
  });
  it('labels', () => {
    expect(countdown(103)).toBe('1:43');
    expect(countdown(7)).toBe('0:07');
    expect(dropHeading(SENT)).toBe('The moment · 21:47');
  });
  it('drop photos first, in the order they came in', () => {
    const photos = [
      { id: 'n1', createdMs: 5 }, { id: 'd2', drop: 'd1', createdMs: 4 }, { id: 'd1', drop: 'd1', createdMs: 3 }, { id: 'x', drop: 'old', createdMs: 2 },
    ];
    expect(sortForDrop(photos, 'd1').map((p) => p.id)).toEqual(['d1', 'd2', 'n1', 'x']);
    expect(sortForDrop(photos, null).map((p) => p.id)).toEqual(['n1', 'd2', 'd1', 'x']);
  });
});
