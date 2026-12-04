import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { bringFrom, cleanBringText, type BringItem } from './bringCore';

const bringCol = (planId: string) => collection(db, 'plans', planId, 'bring');

/** The plan's bring list, oldest first. */
export function subscribeBring(planId: string, cb: (items: BringItem[]) => void) {
  return onSnapshot(
    query(bringCol(planId), orderBy('createdAt')),
    (snap) => cb(snap.docs.map((d) => bringFrom(d.id, d.data())).filter((i) => i.text)),
    () => cb([]),
  );
}

/** Add something to bring (optionally "and I'll bring it"). */
export function addBring(planId: string, uid: string, text: string, mine = false) {
  return addDoc(bringCol(planId), {
    text: cleanBringText(text),
    addedBy: uid,
    bringer: mine ? uid : null,
    createdAt: serverTimestamp(),
    ...(mine ? { claimedAt: serverTimestamp() } : {}),
  });
}

/** "I'll bring it" — only works while nobody is (the rules check). */
export const claimBring = (planId: string, id: string, uid: string) =>
  updateDoc(doc(bringCol(planId), id), { bringer: uid, claimedAt: serverTimestamp() });

/** Let go of it (yours; the host can free anyone's). */
export const releaseBring = (planId: string, id: string) =>
  updateDoc(doc(bringCol(planId), id), { bringer: null, claimedAt: null });

export const removeBring = (planId: string, id: string) => deleteDoc(doc(bringCol(planId), id));
