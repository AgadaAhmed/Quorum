import { arrayUnion, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';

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
  await updateDoc(doc(db, 'users', toId), {
    friendRequests: arrayUnion({ fromId: myUid, fromName: myName }),
  });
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
