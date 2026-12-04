import { arrayRemove, arrayUnion, doc, getDoc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';

export type FriendRequest = { fromId: string; fromName: string };

/**
 * Send a friend request from `myUid` to `toId`. Writes a {fromId, fromName}
 * entry onto the recipient's `friendRequests` array — the exact shape that
 * social.tsx reads and the `onUserUpdate` Cloud Function pushes on. Throws on
 * failure so callers can roll back their own optimistic UI.
 *
 * Shared by the Friends screen (social.tsx) and the plan participant list
 * (plan-detail.tsx) so there is one implementation of "add a friend".
 */
export async function sendFriendRequest(myUid: string, toId: string): Promise<void> {
  const mySnap = await getDoc(doc(db, 'users', myUid));
  const myName = mySnap.data()?.displayName || 'Someone';
  // `sentRequests` on your own doc (only you can write it) is what proves to
  // acceptFriendRequest that you really asked.
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', myUid), { sentRequests: arrayUnion(toId) });
  batch.update(doc(db, 'users', toId), { friendRequests: arrayUnion({ fromId: myUid, fromName: myName }) });
  await batch.commit();
}

/** Take back a request you sent: off their list and off your sentRequests. */
export async function cancelFriendRequest(myUid: string, toId: string): Promise<void> {
  const toSnap = await getDoc(doc(db, 'users', toId));
  const exact = ((toSnap.data()?.friendRequests || []) as FriendRequest[]).find((r) => r.fromId === myUid);
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', myUid), { sentRequests: arrayRemove(toId) });
  if (exact) batch.update(doc(db, 'users', toId), { friendRequests: arrayRemove(exact) });
  await batch.commit();
}

/**
 * Accept `fromId`'s request. Both friends lists are written by the
 * acceptFriendRequest function — the rules no longer let you add yourself to
 * someone else's friends.
 */
export async function acceptFriendRequest(fromId: string): Promise<void> {
  await httpsCallable(functions, 'acceptFriendRequest')({ fromId });
}

/**
 * Whether to offer an "Add friend" button for a user in a shared context (e.g.
 * a plan's participant list): not yourself, not already a friend, and you
 * haven't already sent them a request in this session. Pure and side-effect
 * free so it can be unit-tested without Firebase.
 */
export function canSendFriendRequest(
  targetId: string,
  myUid: string,
  myFriends: string[],
  sentThisSession: Set<string>
): boolean {
  if (!targetId || targetId === myUid) return false;
  if (myFriends.includes(targetId)) return false;
  if (sentThisSession.has(targetId)) return false;
  return true;
}
