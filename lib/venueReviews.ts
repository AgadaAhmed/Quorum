import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { cleanReview, type QuorumReview } from './reviewUtils';

// Quorum's own venue reviews, one per person per place:
//   venueReviews/{placeId}/reviews/{uid} = { rating 1-5, text, authorId, authorName, createdAt, updatedAt }
// Pure helpers (best/worst, average, clean) live in ./reviewUtils.

export { REVIEW_TEXT_MAX, averageRating, bestAndWorst, cleanReview, type QuorumReview } from './reviewUtils';

export function subscribeVenueReviews(placeId: string, cb: (r: QuorumReview[]) => void) {
  return onSnapshot(
    collection(db, 'venueReviews', placeId, 'reviews'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as QuorumReview)),
    () => cb([]),
  );
}

/** Create or replace your own review of a venue. */
export async function saveVenueReview(
  placeId: string, uid: string, authorName: string, rating: number, text: string, isNew: boolean,
) {
  const clean = cleanReview(rating, text);
  await setDoc(
    doc(db, 'venueReviews', placeId, 'reviews', uid),
    {
      ...clean,
      authorId: uid,
      authorName: (authorName || 'Someone').slice(0, 50),
      updatedAt: serverTimestamp(),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true },
  );
}

export function deleteVenueReview(placeId: string, uid: string) {
  return deleteDoc(doc(db, 'venueReviews', placeId, 'reviews', uid));
}
