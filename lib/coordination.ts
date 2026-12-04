// Plan coordination — the writes and server calls. Each person writes only
// their own plans/{planId}/members/{uid}; Cloud Functions (functions/index.js)
// tally times, lock, run the waitlist, nudge and remind.
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';
import { clampPlusOnes, membersFromDocs, type PlanMember } from './coordinationCore';

export * from './coordinationCore';

const memberRef = (planId: string, uid: string) => doc(db, 'plans', planId, 'members', uid);

/** Everyone's records in a plan (only people in the plan may read them). */
export function subscribeMembers(planId: string, cb: (members: PlanMember[]) => void) {
  return onSnapshot(
    collection(db, 'plans', planId, 'members'),
    (snap) => cb(membersFromDocs(snap.docs.map((d) => ({ id: d.id, data: d.data() })))),
    () => cb([]),
  );
}

/** The times I can make (find a time). */
export function setAvailability(planId: string, uid: string, optionIds: string[]) {
  return setDoc(memberRef(planId, uid), { availability: optionIds, updatedAt: serverTimestamp() }, { merge: true });
}

/** How many guests I'm bringing — a headcount note for the host. */
export function setPlusOnes(planId: string, uid: string, n: number) {
  return setDoc(memberRef(planId, uid), { plusOnes: clampPlusOnes(n), updatedAt: serverTimestamp() }, { merge: true });
}

/** Leaving a plan takes my record (times, +1s, position) with me. */
export function clearMember(planId: string, uid: string) {
  return deleteDoc(memberRef(planId, uid)).catch(() => {});
}

export type JoinResult = {
  planId: string;
  joined?: boolean;
  alreadyJoined?: boolean;
  waitlisted?: boolean;
  position?: number;
};

/** The callable error code without its "functions/" prefix, e.g. "resource-exhausted". */
export const callableCode = (e: unknown): string =>
  String((e as { code?: string } | null)?.code || '').replace(/^functions\//, '');

export async function lockPlanTime(planId: string, optionId: string) {
  await httpsCallable(functions, 'lockPlanTime')({ planId, optionId });
}

export async function nudgeFriend(planId: string, toUid: string) {
  await httpsCallable(functions, 'nudgeFriend')({ planId, toUid });
}

/** Join a public plan — or its waitlist when it's full. */
export async function joinWaitlist(planId: string): Promise<JoinResult> {
  const { data } = await httpsCallable<{ planId: string }, JoinResult>(functions, 'joinWaitlist')({ planId });
  return data;
}

export async function leaveWaitlist(planId: string) {
  await httpsCallable(functions, 'leaveWaitlist')({ planId });
}

/** Join by invite code; a full plan puts you on its waitlist. */
export async function joinByCode(code: string): Promise<JoinResult> {
  const { data } = await httpsCallable<{ code: string; allowWaitlist: boolean }, JoinResult>(functions, 'joinPlanByCode')({
    code,
    allowWaitlist: true,
  });
  return data;
}
