jest.mock('../lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({}));

import { bestAndWorst, averageRating, cleanReview } from '../lib/reviewUtils';

const r = (rating: number | null, text = 'x', author = 'a') => ({ rating, text, author });

describe('bestAndWorst', () => {
  it('picks the highest- and lowest-rated reviews that have text', () => {
    const { best, worst } = bestAndWorst([r(3, 'ok'), r(5, 'great'), r(1, 'awful'), r(4, 'good')]);
    expect(best?.text).toBe('great');
    expect(worst?.text).toBe('awful');
  });

  it('prefers the longer review when ratings tie', () => {
    const { best } = bestAndWorst([r(5, 'nice'), r(5, 'nice place, friendly staff')]);
    expect(best?.text).toBe('nice place, friendly staff');
  });

  it('gives no worst when every review has the same rating', () => {
    const { best, worst } = bestAndWorst([r(5, 'a'), r(5, 'bb')]);
    expect(best).toBeDefined();
    expect(worst).toBeUndefined();
  });

  it('ignores reviews with no rating or no text', () => {
    const { best, worst } = bestAndWorst([r(null, 'no stars'), r(5, ''), r(2, 'meh')]);
    expect(best?.text).toBe('meh');
    expect(worst).toBeUndefined();
  });

  it('handles an empty list', () => {
    expect(bestAndWorst([])).toEqual({ best: undefined, worst: undefined });
  });
});

describe('averageRating', () => {
  it('averages to one decimal and ignores unrated', () => {
    expect(averageRating([r(5), r(4), r(null)])).toBe(4.5);
    expect(averageRating([])).toBeNull();
  });
});

describe('cleanReview', () => {
  it('clamps the rating to 1..5 whole stars and trims the text', () => {
    expect(cleanReview(7, '  hi  ')).toEqual({ rating: 5, text: 'hi' });
    expect(cleanReview(0.2, 'x'.repeat(900)).rating).toBe(1);
    expect(cleanReview(3, 'x'.repeat(900)).text).toHaveLength(500);
  });
});
