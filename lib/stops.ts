import { doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Stop } from './stopsCore';

/** Save the night's stops (host only; [] clears them), starting everyone at stop 1 when asked. */
export const saveStops = (planId: string, stops: Stop[], resetCurrent = false) =>
  updateDoc(doc(db, 'plans', planId), stops.length ? { stops, ...(resetCurrent ? { currentStop: 0 } : {}) } : { stops: null });

/** Move everyone on (the server tells the people going). */
export const moveToStop = (planId: string, index: number) => updateDoc(doc(db, 'plans', planId), { currentStop: index });
