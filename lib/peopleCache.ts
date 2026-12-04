// Names and faces for small avatar rows. One in-memory cache for the session;
// missing people are fetched 10 at a time (Firestore's `in` limit), and
// callers asking for the same person at once share one request.
import { useEffect, useState } from 'react';
import { collection, documentId, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';

export type PersonLite = {
  name: string;
  avatarUrl?: string;
  avatarGifUrl?: string;
  avatarStillUrl?: string;
};

const cache = new Map<string, PersonLite>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

async function fetchBatch(ids: string[]) {
  const snap = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', ids)));
  snap.docs.forEach((d) => {
    const u = d.data();
    cache.set(d.id, {
      name: u.displayName || u.username || 'Someone',
      avatarUrl: u.avatarUrl, avatarGifUrl: u.avatarGifUrl, avatarStillUrl: u.avatarStillUrl,
    });
  });
  ids.forEach((id) => { if (!cache.has(id)) cache.set(id, { name: 'Someone' }); });
}

export function loadPeople(uids: string[]): Promise<void> {
  const missing = [...new Set(uids)].filter((u) => u && !cache.has(u) && !inflight.has(u));
  for (let i = 0; i < missing.length; i += 10) {
    const ids = missing.slice(i, i + 10);
    const p = fetchBatch(ids)
      .catch(() => {})
      .finally(() => { ids.forEach((id) => inflight.delete(id)); listeners.forEach((l) => l()); });
    ids.forEach((id) => inflight.set(id, p));
  }
  const pending = uids.map((u) => inflight.get(u)).filter(Boolean) as Promise<void>[];
  return Promise.all(pending).then(() => {});
}

/** uid → person for the given uids (whatever's cached now; re-renders as more arrive). */
export function usePeople(uids: string[]): Record<string, PersonLite> {
  const key = uids.join(',');
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    loadPeople(key ? key.split(',') : []);
    return () => { listeners.delete(l); };
  }, [key]);
  const out: Record<string, PersonLite> = {};
  uids.forEach((u) => { const p = cache.get(u); if (p) out[u] = p; });
  return out;
}
