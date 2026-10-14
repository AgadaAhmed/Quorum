// The in-app notification list — Firestore side. Cloud Functions write it;
// the owner reads it and marks entries read.
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { feedFromDocs, type FeedItem } from './notificationFeedCore';

export * from './notificationFeedCore';

const FEED_LIMIT = 50;

export function subscribeFeed(uid: string, cb: (items: FeedItem[]) => void) {
  return onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), orderBy('updatedAt', 'desc'), limit(FEED_LIMIT)),
    (snap) => cb(feedFromDocs(snap.docs.map((d) => ({ id: d.id, data: d.data() })))),
    () => cb([]),
  );
}

/** Mark one entry read (it may not exist yet — that's fine). */
export function markFeedRead(uid: string, id: string) {
  return updateDoc(doc(db, 'users', uid, 'notifications', id), { read: true, count: 0 }).catch(() => {});
}

export async function markAllFeedRead(uid: string, items: FeedItem[]) {
  const unread = items.filter((i) => !i.read);
  if (!unread.length) return;
  const batch = writeBatch(db);
  for (const i of unread) batch.update(doc(db, 'users', uid, 'notifications', i.id), { read: true, count: 0 });
  await batch.commit();
}
