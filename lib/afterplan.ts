// After the plan (Phase 3) — the Firestore side: "did it happen?" answers,
// chip in, stats, last time's photos. Cloud Functions settle outcomes, keep
// streaks and send the pushes.
import {
  collection, deleteField, doc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import { planStartMs } from './mapCore';
import { statsFromDoc, type ChipIn, type SquadStats, type UserStats } from './afterplanCore';

export * from './afterplanCore';

const memberRef = (planId: string, uid: string) => doc(db, 'plans', planId, 'members', uid);

/** My answer to "Did it happen?" (changeable). */
export const setHappened = (planId: string, uid: string, happened: boolean) =>
  setDoc(memberRef(planId, uid), { happened, updatedAt: serverTimestamp() }, { merge: true });

/** Chip in: I've paid (or not). */
export const setPaid = (planId: string, uid: string, paid: boolean) =>
  setDoc(memberRef(planId, uid), { paid, updatedAt: serverTimestamp() }, { merge: true });

/** Host: set up, change or remove chip in. */
export const setChipIn = (planId: string, chipIn: ChipIn | null) => updateDoc(doc(db, 'plans', planId), { chipIn });

/** Host: confirm someone paid (or undo it). */
export const confirmPaid = (planId: string, uid: string, on: boolean) =>
  updateDoc(doc(db, 'plans', planId), { [`chipInConfirmed.${uid}`]: on ? true : deleteField() });

/** Host: remind whoever hasn't paid (the server allows once a day). */
export async function remindChipIn(planId: string): Promise<number> {
  const { data } = await httpsCallable<{ planId: string }, { reminded: number }>(functions, 'remindChipIn')({ planId });
  return data.reminded;
}

export function subscribeUserStats(uid: string, cb: (s: UserStats) => void) {
  return onSnapshot(doc(db, 'userStats', uid), (s) => cb(statsFromDoc(s.data())), () => cb(statsFromDoc(null)));
}

/** A squad's streak stats (server-kept) and its name. */
export function subscribeSquadStats(squadId: string, cb: (s: SquadStats | null, name: string) => void) {
  return onSnapshot(
    doc(db, 'squads', squadId),
    (s) => cb((s.data()?.stats as SquadStats) ?? null, String(s.data()?.name || '')),
    () => cb(null, ''),
  );
}

/** The squad's most recent plan that happened before this one (for "Last time…"). */
export async function lastSquadPlan(uid: string, squadId: string, beforePlanId: string): Promise<{ id: string; title: string } | null> {
  const snap = await getDocs(query(collection(db, 'plans'), where('participants', 'array-contains', uid)));
  const rows = snap.docs
    .filter((d) => d.id !== beforePlanId && d.data().squadId === squadId && d.data().happened === 'yes')
    .map((d) => ({ id: d.id, title: String(d.data().title || ''), startMs: planStartMs(d.data().dateTimestamp) ?? 0 }))
    .sort((a, b) => b.startMs - a.startMs);
  return rows[0] ? { id: rows[0].id, title: rows[0].title } : null;
}

export function subscribeMomentUrls(planId: string, max: number, cb: (urls: string[]) => void) {
  return onSnapshot(
    query(collection(db, 'plans', planId, 'moments'), limit(max)),
    (snap) => cb(snap.docs.map((d) => String(d.data().url || '')).filter(Boolean)),
    () => cb([]),
  );
}
