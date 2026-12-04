import {
  freshness, kmh, compass, separation, steady, trackFix, shouldPublish, viewersFor,
  LIVE_WITHIN_MS, STALE_AFTER_MS, isStale, type Fix, type TrackState,
} from '../lib/liveLocationCore';

const fix = (at: number, lat: number, lng: number, acc = 10): Fix => ({ at, lat, lng, acc });

describe('freshness', () => {
  const now = 1_000_000_000;
  it('reads as live inside two minutes', () => {
    expect(freshness(now - LIVE_WITHIN_MS + 1, now)).toBe('live');
  });
  it('then minutes, then hours', () => {
    expect(freshness(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(freshness(now - 3 * 3600_000, now)).toBe('3 h ago');
  });
  it('marks pins older than 12 hours stale', () => {
    expect(isStale(now - STALE_AFTER_MS - 1, now)).toBe(true);
    expect(isStale(now - 1000, now)).toBe(false);
  });
});

describe('small formatters', () => {
  it('converts m/s to km/h', () => {
    expect(kmh(10)).toBe(36);
    expect(kmh(null)).toBeNull();
  });
  it('turns a heading into a compass point', () => {
    expect(compass(0)).toBe('N');
    expect(compass(90)).toBe('E');
    expect(compass(-45)).toBe('NW');
    expect(compass(null)).toBeNull();
  });
});

describe('separation', () => {
  it('calls two fixes together when they overlap within accuracy', () => {
    const a = { lat: -26.2, lng: 28.0, accuracy: 20 };
    const b = { lat: -26.2001, lng: 28.0, accuracy: 20 }; // ~11 m apart
    expect(separation(a, b).together).toBe(true);
    expect(separation(a, { lat: -26.21, lng: 28.0, accuracy: 5 }).together).toBe(false);
  });
});

describe('steady', () => {
  it('weights sharper fixes more and keeps the best accuracy', () => {
    const s = steady([fix(1, 0, 0, 100), fix(2, 1, 1, 5)]);
    expect(s.lat).toBeGreaterThan(0.99);
    expect(s.acc).toBe(5);
    expect(s.at).toBe(2);
  });
});

describe('trackFix', () => {
  const start: TrackState = { recent: [], prev: null, movingStreak: 0 };
  it('averages while standing still', () => {
    let st = start;
    const a = trackFix(st, fix(0, 0, 0, 20), 0);
    st = a.state;
    const b = trackFix(st, fix(10_000, 0.00001, 0, 20), 0);
    expect(b.moving).toBe(false);
    expect(b.state.recent).toHaveLength(2);
  });
  it('needs two fast readings in a row before calling it moving', () => {
    let st = start;
    const one = trackFix(st, fix(0, 0, 0, 10), 3);
    expect(one.moving).toBe(false);
    st = one.state;
    const two = trackFix(st, fix(1000, 0.0001, 0, 10), 3);
    expect(two.moving).toBe(true);
    expect(two.fix.lat).toBe(0.0001); // live fix, not averaged
  });
  it('derives speed when the GPS gives none', () => {
    const one = trackFix(start, fix(0, 0, 0, 5), null);
    const two = trackFix(one.state, fix(10_000, 0.001, 0, 5), null); // ~111 m in 10 s
    expect(two.speed).toBeGreaterThan(10);
  });
});

describe('shouldPublish', () => {
  const last = { fix: fix(0, 0, 0, 20) };
  it('always publishes the first fix', () => {
    expect(shouldPublish(null, fix(0, 0, 0), false, 0)).toBe(true);
  });
  it('holds back a still phone for 15 s unless it moved 15 m', () => {
    expect(shouldPublish(last, fix(5000, 0, 0, 20), false, 5000)).toBe(false);
    expect(shouldPublish(last, fix(16_000, 0, 0, 20), false, 16_000)).toBe(true);
    expect(shouldPublish(last, fix(5000, 0.0002, 0, 20), false, 5000)).toBe(true); // ~22 m
  });
  it('updates every 5 s while moving', () => {
    expect(shouldPublish(last, fix(6000, 0, 0, 20), true, 6000)).toBe(true);
  });
  it('publishes a much sharper fix straight away', () => {
    expect(shouldPublish(last, fix(2000, 0, 0, 5), false, 2000)).toBe(true);
  });
});

describe('viewersFor', () => {
  it('is all friends minus blocked and me, or just the picked ones', () => {
    expect(viewersFor('me', ['a', 'b', 'me', 'c'], ['b'], null)).toEqual(['a', 'c']);
    expect(viewersFor('me', ['a', 'b', 'c'], [], ['c', 'z'])).toEqual(['c']);
  });
});
