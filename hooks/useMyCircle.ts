import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { viewersFor } from '../lib/liveLocationCore';

export type MyCircle = {
  uid: string;
  name: string;
  friends: string[];
  /** Friends minus anyone I've blocked — who sees my free status and ideas. */
  audience: string[];
};

const EMPTY: MyCircle = { uid: '', name: '', friends: [], audience: [] };

/** The signed-in user's friends (live), for free now, ideas and squads. */
export function useMyCircle(): MyCircle {
  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  const [circle, setCircle] = useState<MyCircle>(EMPTY);
  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid || '')), []);
  useEffect(() => {
    if (!uid) { setCircle(EMPTY); return; }
    return onSnapshot(doc(db, 'users', uid), (snap) => {
      const d = snap.data() || {};
      const friends: string[] = Array.isArray(d.friends) ? d.friends : [];
      const blocked: string[] = Array.isArray(d.blockedUsers) ? d.blockedUsers : [];
      setCircle({ uid, name: d.displayName || d.username || 'Me', friends, audience: viewersFor(uid, friends, blocked, null) });
    }, () => {});
  }, [uid]);
  return circle;
}
