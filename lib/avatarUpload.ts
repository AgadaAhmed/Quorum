import * as ImagePicker from 'expo-image-picker';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';

export type PickResult = { ok: true; url: string } | { ok: false; reason: 'cancelled' | 'permission' | 'failed' };

/**
 * Pick a square photo and make it the profile picture (Storage avatars/{uid}).
 * Clears any GIF avatar at the same time — a GIF always wins over a photo when
 * avatars render, so without this an upload would look like it did nothing.
 * Same fields the web app writes.
 */
export async function pickAndUploadAvatar(uid: string): Promise<PickResult> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') return { ok: false, reason: 'permission' };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images' as ImagePicker.MediaType],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled || !result.assets[0]) return { ok: false, reason: 'cancelled' };
  try {
    const blob = await (await fetch(result.assets[0].uri)).blob();
    const r = ref(storage, `avatars/${uid}`);
    await uploadBytes(r, blob);
    const url = await getDownloadURL(r);
    await updateDoc(doc(db, 'users', uid), { avatarUrl: url, avatarGifUrl: '', avatarStillUrl: '' });
    return { ok: true, url };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Remove the profile picture entirely (back to initials). */
export function removeAvatar(uid: string) {
  return updateDoc(doc(db, 'users', uid), { avatarUrl: deleteField(), avatarGifUrl: '', avatarStillUrl: '' });
}
