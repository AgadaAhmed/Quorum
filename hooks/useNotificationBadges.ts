import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { hasUnreadDMs, type DMThreadLite } from '../lib/notifications';

export type NotificationBadges = {
  /** Number of pending incoming friend requests. */
  friendRequests: number;
  /** True when at least one DM has an unread incoming message. */
  hasUnreadDMs: boolean;
};

const EMPTY: NotificationBadges = { friendRequests: 0, hasUnreadDMs: false };

/**
 * Single source of truth for the app's red notification dots. Subscribes to the
 * signed-in user's doc (`friendRequests` and the `dmReads` map) and to their DM
 * rooms, and derives whether each badge should show.
 *
 * - Friend requests come straight from `users/{uid}.friendRequests`.
 * - Unread DMs compare each room's `lastTimestamp` against `dmReads[roomId]`,
 *   which chat.tsx stamps when you open/view a DM. You are never notified about
 *   your own messages.
 */
export function useNotificationBadges(): NotificationBadges {
  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  const [friendRequests, setFriendRequests] = useState(0);
  const [readsMillis, setReadsMillis] = useState<Record<string, number>>({});
  const [threads, setThreads] = useState<DMThreadLite[]>([]);

  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid || '')), []);

  // User doc → friend-request count + DM read cursors.
  useEffect(() => {
    if (!uid) {
      setFriendRequests(0);
      setReadsMillis({});
      return;
    }
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        const d = snap.data() || {};
        setFriendRequests(Array.isArray(d.friendRequests) ? d.friendRequests.length : 0);
        const reads = (d.dmReads || {}) as Record<string, Timestamp>;
        const millis: Record<string, number> = {};
        for (const [roomId, ts] of Object.entries(reads)) {
          millis[roomId] = ts?.toMillis?.() || 0;
        }
        setReadsMillis(millis);
      },
      () => {}
    );
  }, [uid]);

  // DM rooms (single array-contains filter needs no composite index).
  useEffect(() => {
    if (!uid) {
      setThreads([]);
      return;
    }
    const q = query(collection(db, 'chats'), where('participants', 'array-contains', uid));
    const unsub: Unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rows: DMThreadLite[] = snap.docs
          .filter((d) => d.id.startsWith('dm__'))
          .map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              lastSenderId: data.lastSenderId,
              lastMillis: (data.lastTimestamp as Timestamp | undefined)?.toMillis?.() || 0,
            };
          });
        setThreads(rows);
      },
      () => {}
    );
    return unsub;
  }, [uid]);

  if (!uid) return EMPTY;
  return { friendRequests, hasUnreadDMs: hasUnreadDMs(threads, readsMillis, uid) };
}
