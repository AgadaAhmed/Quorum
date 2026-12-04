import { busyBlocks, clashLine, clashWith, freeOptionIds, tonightHint } from '../lib/calendarCore';

const at = (h: number, m = 0, day = 16) => new Date(2026, 9, day, h, m).getTime();

describe('calendar clashes', () => {
  it('busy blocks skip all-day, free and cancelled events, and merge overlaps', () => {
    const b = busyBlocks([
      { startDate: new Date(at(14)), endDate: new Date(at(15)) },
      { startDate: new Date(at(14, 30)), endDate: new Date(at(16)) },
      { startDate: new Date(at(0)), endDate: new Date(at(23, 59)), allDay: true },
      { startDate: new Date(at(18)), endDate: new Date(at(19)), availability: 'free' },
      { startDate: new Date(at(20)), endDate: new Date(at(21)), status: 'CANCELED' },
      { startDate: 'nonsense', endDate: new Date(at(21)) },
    ]);
    expect(b).toEqual([[at(14), at(16)]]);
  });
  it('a plan clashes when its first two hours overlap', () => {
    const b = busyBlocks([{ startDate: new Date(at(14)), endDate: new Date(at(16)) }]);
    expect(clashWith(b, at(13))).toEqual([at(14), at(16)]);
    expect(clashWith(b, at(16))).toBeNull();
    expect(clashWith(b, at(11, 30))).toBeNull();
    expect(clashLine([at(14), at(16)])).toBe('Busy 14:00–16:00 in your calendar');
  });
  it('the free times on offer, still ahead', () => {
    const b = busyBlocks([{ startDate: new Date(at(18)), endDate: new Date(at(20)) }]);
    const options = [{ id: 'a', startMs: at(12) }, { id: 'b', startMs: at(19) }, { id: 'c', startMs: at(20, 30) }, { id: 'd', startMs: null }];
    expect(freeOptionIds(options, b, at(13))).toEqual(['c']);
  });
  it('tonight: clear, or what is on', () => {
    expect(tonightHint([], at(12))).toBe('Your calendar’s clear tonight');
    expect(tonightHint(busyBlocks([{ startDate: new Date(at(19)), endDate: new Date(at(22)) }]), at(12))).toBe('Your calendar has something tonight at 19:00');
    expect(tonightHint(busyBlocks([{ startDate: new Date(at(9)), endDate: new Date(at(10)) }]), at(12))).toBe('Your calendar’s clear tonight');
    expect(tonightHint(null, at(12))).toBeNull();
  });
});
