// Pick a place together — the Firestore side: start/stop (server, host only)
// and my own swipes (my member record).
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import type { PickOption } from './pickPlaceCore';

export * from './pickPlaceCore';

export async function startPlacePick(planId: string, options: PickOption[]): Promise<void> {
  await httpsCallable(functions, 'startPlacePick')({ planId, options });
}
export async function stopPlacePick(planId: string): Promise<void> {
  await httpsCallable(functions, 'startPlacePick')({ planId, cancel: true });
}
export const swipePlace = (planId: string, uid: string, placeId: string, yes: boolean) =>
  setDoc(doc(db, 'plans', planId, 'members', uid), { swipes: { [placeId]: yes }, updatedAt: serverTimestamp() }, { merge: true });
