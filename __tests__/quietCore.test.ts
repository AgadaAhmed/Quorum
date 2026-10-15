import { fromHhmm, isChatMuted, muteLabel, muteUntil, quietFrom, toHhmm } from '../lib/quietCore';

const H = 3600_000;
const NOW = new Date(2026, 9, 16, 12, 0).getTime();

describe('quiet hours', () => {
  it('cleans up what was saved', () => {
    expect(quietFrom(undefined)).toEqual({ on: false, from: '22:00', to: '07:00' });
    expect(quietFrom({ on: true, from: '23:30', to: '06:00', tz: 'Africa/Johannesburg' }))
      .toEqual({ on: true, from: '23:30', to: '06:00', tz: 'Africa/Johannesburg' });
    expect(quietFrom({ on: 'yes', from: '25:00', to: 7 })).toEqual({ on: false, from: '22:00', to: '07:00' });
  });
  it('round-trips times for the picker', () => {
    expect(toHhmm(fromHhmm('07:05', new Date(NOW)))).toBe('07:05');
    expect(toHhmm(fromHhmm('nonsense', new Date(NOW)))).toBe('00:00');
  });
});

describe('muted chats', () => {
  it('mutes for 8 hours, a week, or until turned back on', () => {
    expect(muteUntil('8h', NOW)).toBe(NOW + 8 * H);
    expect(muteUntil('week', NOW)).toBe(NOW + 7 * 24 * H);
    expect(muteUntil('always', NOW)).toBe(0);
  });
  it('knows when a mute is on and says until when', () => {
    const muted = { a: NOW + 6 * H, b: 0, c: NOW - 1, d: NOW + 50 * H };
    expect(isChatMuted(muted, 'a', NOW)).toBe(true);
    expect(isChatMuted(muted, 'b', NOW)).toBe(true);
    expect(isChatMuted(muted, 'c', NOW)).toBe(false);
    expect(isChatMuted(undefined, 'a', NOW)).toBe(false);
    expect(muteLabel(muted, 'a', NOW)).toBe('Muted until 18:00');
    expect(muteLabel(muted, 'b', NOW)).toBe('Muted');
    expect(muteLabel(muted, 'c', NOW)).toBeNull();
    expect(muteLabel(muted, 'd', NOW)).toMatch(/^Muted until \w{3} 14:00$/);
  });
});
