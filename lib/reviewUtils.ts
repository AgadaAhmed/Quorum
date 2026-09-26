// Pure venue-review helpers (no Firebase import) so UI + tests can use them freely.
import type { Timestamp } from 'firebase/firestore';

export const REVIEW_TEXT_MAX = 500;

export type QuorumReview = {
  id: string; // = author uid
  rating: number;
  text: string;
  authorId: string;
  authorName: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
};

/** Anything review-shaped: a Google review or a Quorum one. */
type Rated = { rating: number | null; text: string };

/**
 * Best = highest-rated review with text; worst = lowest-rated with text, only
 * when it's actually lower than the best (otherwise there's no "worst").
 * Ties go to the longer (more useful) review.
 */
export function bestAndWorst<T extends Rated>(reviews: T[]): { best?: T; worst?: T } {
  const usable = reviews.filter((r) => typeof r.rating === 'number' && r.text.trim());
  if (!usable.length) return { best: undefined, worst: undefined };
  const byBest = [...usable].sort((a, b) => b.rating! - a.rating! || b.text.length - a.text.length);
  const byWorst = [...usable].sort((a, b) => a.rating! - b.rating! || b.text.length - a.text.length);
  const best = byBest[0];
  const worst = byWorst[0].rating! < best.rating! ? byWorst[0] : undefined;
  return { best, worst };
}

export function averageRating(reviews: { rating: number | null }[]): number | null {
  const rated = reviews.filter((r): r is { rating: number } => typeof r.rating === 'number');
  if (!rated.length) return null;
  return Math.round((rated.reduce((s, r) => s + r.rating, 0) / rated.length) * 10) / 10;
}

export function cleanReview(rating: number, text: string) {
  return {
    rating: Math.min(5, Math.max(1, Math.round(rating))),
    text: text.trim().slice(0, REVIEW_TEXT_MAX),
  };
}
