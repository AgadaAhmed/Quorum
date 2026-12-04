import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import type { Balance } from './balancesCore';

// The last answer, so a person's own Balances screen opens straight away.
let last: Balance[] | null = null;
export const cachedBalances = () => last;

export async function fetchBalances(): Promise<Balance[]> {
  const res = await httpsCallable(functions, 'myBalances')({});
  last = ((res.data as { people?: Balance[] })?.people ?? []).filter((p) => p && p.uid);
  return last;
}

/** You paid: mark yourself paid on each of those plans (your own member record). */
export async function markIPaid(uid: string, planIds: string[]) {
  for (const id of planIds) {
    await setDoc(doc(db, 'plans', id, 'members', uid), { paid: true, updatedAt: serverTimestamp() }, { merge: true });
  }
}

/** You're the host and it came in: confirm their payment on each of those plans. */
export async function markReceived(fromUid: string, planIds: string[]) {
  for (const id of planIds) {
    await updateDoc(doc(db, 'plans', id), { [`chipInConfirmed.${fromUid}`]: true });
  }
}
