import { formatClock, nextRate, rateLabel, voicePreview } from '../lib/voiceCore';
import { previewOf } from '../lib/chatPreview';

describe('voice notes', () => {
  it('clock labels', () => {
    expect(formatClock(12_400)).toBe('0:12');
    expect(formatClock(75_000)).toBe('1:15');
    expect(formatClock(-5)).toBe('0:00');
    expect(voicePreview(9_000)).toBe('Voice note (0:09)');
  });
  it('speeds go 1× → 1.5× → 2× → 1×', () => {
    expect(nextRate(1)).toBe(1.5);
    expect(nextRate(1.5)).toBe(2);
    expect(nextRate(2)).toBe(1);
    expect([1, 1.5, 2].map(rateLabel)).toEqual(['1×', '1.5×', '2×']);
  });
  it('inbox and reply previews say it was a voice note', () => {
    expect(previewOf({ type: 'voice', durationMs: 31_000 })).toBe('Voice note (0:31)');
  });
});
