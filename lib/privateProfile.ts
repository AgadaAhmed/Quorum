import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// Owner-only profile fields. users/{uid} is readable by every signed-in user
// (friend lookups, chat, profiles), so anything private lives in
// users/{uid}/private/info, which the rules let only the owner read or write.
// The onUserWritten Cloud Function moves these off the public doc if an older
// build still writes them there.

export type PrivateProfile = {
  email?: string;
  pushToken?: string;
  /** Android FCM device token — the functions send to it directly. */
  fcmToken?: string;
  emergencyContact?: { name: string; phone: string } | null;
  /** No pushes in this window except SOS and plans happening tonight (lib/quietCore). */
  quietHours?: { on: boolean; from: string; to: string; tz?: string };
  /** Muted chats: room id → until (ms), 0 = until turned back on. */
  mutedChats?: Record<string, number>;
};

export const privateProfileRef = (uid: string) => doc(db, 'users', uid, 'private', 'info');

export function setPrivateProfile(uid: string, fields: PrivateProfile) {
  return setDoc(privateProfileRef(uid), fields, { merge: true });
}

export async function getPrivateProfile(uid: string): Promise<PrivateProfile> {
  const snap = await getDoc(privateProfileRef(uid));
  return (snap.data() as PrivateProfile) || {};
}

export function subscribePrivateProfile(uid: string, cb: (p: PrivateProfile) => void) {
  return onSnapshot(
    privateProfileRef(uid),
    (snap) => cb((snap.data() as PrivateProfile) || {}),
    () => cb({}),
  );
}
