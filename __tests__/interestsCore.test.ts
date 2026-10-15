import { MAX_INTERESTS, cleanInterest, savedInterests, toggleInterest } from '../lib/interestsCore';

describe('social interests', () => {
  it('tidies what people type', () => {
    expect(cleanInterest('  live   music ')).toBe('Live music');
    expect(cleanInterest('x'.repeat(40))).toHaveLength(24);
    expect(cleanInterest('   ')).toBe('');
  });
  it('reads saved interests, or null when none were picked', () => {
    expect(savedInterests(['Braai', 'braai', ' hiking', 3, ''])).toEqual(['Braai', 'Hiking']);
    expect(savedInterests([])).toBeNull();
    expect(savedInterests(undefined)).toBeNull();
    expect(savedInterests(Array.from({ length: 12 }, (_, i) => `I${i}`))).toHaveLength(MAX_INTERESTS);
  });
  it('tap to add or remove, up to 8', () => {
    expect(toggleInterest(['Braai'], 'hiking')).toEqual(['Braai', 'Hiking']);
    expect(toggleInterest(['Braai', 'Hiking'], 'braai')).toEqual(['Hiking']);
    const full = Array.from({ length: MAX_INTERESTS }, (_, i) => `I${i}`);
    expect(toggleInterest(full, 'One more')).toBe(full);
  });
});
