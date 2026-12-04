jest.mock('../lib/firebase', () => ({ functions: {} }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
import { shareMessage, wrappedSeason } from '../lib/wrapped';

describe('wrapped', () => {
  it('shows in December and the first half of January', () => {
    expect(wrappedSeason(new Date(2026, 11, 1))).toBe(2026);
    expect(wrappedSeason(new Date(2027, 0, 15))).toBe(2026);
    expect(wrappedSeason(new Date(2027, 0, 16))).toBeNull();
    expect(wrappedSeason(new Date(2026, 9, 15))).toBeNull();
  });
  it('the share message', () => {
    expect(shareMessage({ year: 2026, happened: 14, shareUrl: 'https://quorums.co.za/wrapped/abc' }))
      .toBe('My 2026 in plans: 14 plans that actually happened 🎉 https://quorums.co.za/wrapped/abc');
  });
});
