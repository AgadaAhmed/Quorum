import { doc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import { playlistServiceOf, type Playlist } from './playlistCore';

/** Name the playlist and find its cover (server oEmbed), then put it on the plan. */
export async function savePlaylist(planId: string, uid: string, rawUrl: string): Promise<Playlist> {
  const url = rawUrl.trim();
  const service = playlistServiceOf(url);
  if (!service) throw new Error('not-a-playlist');
  let meta: { title?: string | null; image?: string | null } = {};
  try {
    meta = ((await httpsCallable(functions, 'playlistInfo')({ url })).data as typeof meta) || {};
  } catch {
    // No title or cover: the link still works.
  }
  const playlist: Playlist = { url, service, title: meta.title ?? null, image: meta.image ?? null, addedBy: uid };
  await updateDoc(doc(db, 'plans', planId), { playlist });
  return playlist;
}

export const clearPlaylist = (planId: string) => updateDoc(doc(db, 'plans', planId), { playlist: null });
