// The plan's album (plans/{id}/moments + Storage moments/{planId}/…). Photos picked
// together are one batch, so the others get one "added 3 photos" push.
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';

export const ALBUM_PICK_LIMIT = 10;

const randomId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Uploads the picked photos one by one; returns how many made it. */
export async function addAlbumPhotos(
  planId: string,
  uid: string,
  uris: string[],
  onProgress?: (done: number, total: number) => void,
  /** A moment-drop photo: the plan's dropId (the rules check it). */
  opts?: { drop?: string },
): Promise<{ added: number; failed: number }> {
  const picked = uris.slice(0, ALBUM_PICK_LIMIT);
  const batchId = randomId();
  let added = 0;
  let failed = 0;
  for (let i = 0; i < picked.length; i++) {
    onProgress?.(i, picked.length);
    try {
      const blob = await (await fetch(picked[i])).blob();
      const file = ref(storage, `moments/${planId}/${randomId()}.jpg`);
      await uploadBytes(file, blob, { contentType: 'image/jpeg' });
      await addDoc(collection(db, 'plans', planId, 'moments'), {
        url: await getDownloadURL(file),
        uploadedBy: uid,
        createdAt: serverTimestamp(),
        ...(picked.length > 1 ? { batchId, batchSize: picked.length, batchIndex: added } : {}),
        ...(opts?.drop ? { drop: opts.drop } : {}),
      });
      added++;
    } catch {
      failed++;
    }
  }
  onProgress?.(picked.length, picked.length);
  return { added, failed };
}
