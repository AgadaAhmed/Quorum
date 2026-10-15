// Your birthday (birthdays/{uid}, only you read it; the server tells friends).
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { birthdayFromDoc, type Birthday } from './birthdaysCore';

export * from './birthdaysCore';

export function subscribeMyBirthday(uid: string, cb: (b: Birthday | null) => void) {
  return onSnapshot(doc(db, 'birthdays', uid), (s) => cb(birthdayFromDoc(s.data())), () => cb(null));
}
export const saveMyBirthday = (uid: string, b: Birthday) =>
  setDoc(doc(db, 'birthdays', uid), { month: b.month, day: b.day, tellFriends: b.tellFriends, updatedAt: serverTimestamp() });
export const removeMyBirthday = (uid: string) => deleteDoc(doc(db, 'birthdays', uid));
