import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type MiniUser = {
  id: string;
  displayName?: string;
  username?: string;
  avatarUrl?: string;
  avatarGifUrl?: string;
  avatarStillUrl?: string;
  decorationId?: string | null;
};

// Session cache: the Map tab re-renders on every friend move; profiles don't change that often.
const cache = new Map<string, Promise<MiniUser | null>>();

function fetchUser(id: string): Promise<MiniUser | null> {
  const hit = cache.get(id);
  if (hit) return hit;
  const p = getDoc(doc(db, 'users', id))
    .then((s) => {
      if (!s.exists()) return null;
      const d = s.data();
      return {
        id,
        displayName: d.displayName,
        username: d.username,
        avatarUrl: d.avatarUrl,
        avatarGifUrl: d.avatarGifUrl,
        avatarStillUrl: d.avatarStillUrl,
        decorationId: d.decorationId ?? null,
      } as MiniUser;
    })
    .catch(() => null);
  cache.set(id, p);
  p.then((u) => { if (!u) cache.delete(id); });
  return p;
}

/** Public profiles for a set of uids, keyed by uid. Missing/unreadable ones are skipped. */
export function useUsers(ids: string[]): Record<string, MiniUser> {
  const [users, setUsers] = useState<Record<string, MiniUser>>({});
  const key = [...new Set(ids)].sort().join(',');
  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all(key.split(',').map(fetchUser)).then((rows) => {
      if (!alive) return;
      setUsers((m) => {
        const next = { ...m };
        for (const u of rows) if (u) next[u.id] = u;
        return next;
      });
    });
    return () => { alive = false; };
  }, [key]);
  return users;
}
