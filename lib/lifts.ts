// Lift club — the Firestore side: my offer (my member record) and seats (server).
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';

export * from './liftsCore';

export const offerRide = (planId: string, uid: string, seats: number, from: string) =>
  setDoc(doc(db, 'plans', planId, 'members', uid), { ride: { seats, from: from.trim().slice(0, 60) }, updatedAt: serverTimestamp() }, { merge: true });
export const stopDriving = (planId: string, uid: string) =>
  setDoc(doc(db, 'plans', planId, 'members', uid), { ride: null, updatedAt: serverTimestamp() }, { merge: true });
export async function claimSeat(planId: string, driverUid: string): Promise<number> {
  const { data } = await httpsCallable<{ planId: string; driverUid: string }, { left: number }>(functions, 'claimSeat')({ planId, driverUid });
  return data.left;
}
export async function leaveSeat(planId: string): Promise<void> {
  await httpsCallable(functions, 'leaveSeat')({ planId });
}
