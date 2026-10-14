// Between plans (Phase 2) — the Firestore side: free now, the ideas board,
// squads and their weekly plans. Cloud Functions (functions/index.js) do the
// matching, prompts and weekly-plan creation.
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc,
  Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase';
import { deviceTimeZone } from './coordinationCore';
import {
  DEFAULT_THRESHOLD, MAX_IDEA, MAX_NOTE, freeFromDoc, freeWindow, ideaFromDoc, recurringFromDoc, squadFromDoc,
  type FreeStatus, type FreeWindow, type Idea, type RecurringPlan, type Squad,
} from './hangoutsCore';

export * from './hangoutsCore';

// ── Free now ────────────────────────────────────────────────────────────────

/** Say I'm free tonight / this weekend, to my friends (minus anyone I've blocked). */
export function setFreeNow(uid: string, kind: FreeWindow, note: string, viewers: string[]) {
  const w = freeWindow(kind);
  return setDoc(doc(db, 'freeNow', uid), {
    window: kind,
    note: note.trim().slice(0, MAX_NOTE),
    from: Timestamp.fromDate(w.from),
    until: Timestamp.fromDate(w.until),
    timeZone: deviceTimeZone(),
    viewers: viewers.filter((v) => v && v !== uid).slice(0, 1000),
    updatedAt: serverTimestamp(),
  });
}

export const clearFreeNow = (uid: string) => deleteDoc(doc(db, 'freeNow', uid));

export function subscribeMyFree(uid: string, cb: (f: FreeStatus | null) => void) {
  return onSnapshot(doc(db, 'freeNow', uid), (s) => cb(s.exists() ? freeFromDoc(uid, s.data()) : null), () => cb(null));
}

/** Friends who've said they're free (and show it to me). */
export function subscribeFriendsFree(uid: string, cb: (rows: FreeStatus[]) => void) {
  return onSnapshot(
    query(collection(db, 'freeNow'), where('viewers', 'array-contains', uid)),
    (snap) => cb(snap.docs.map((d) => freeFromDoc(d.id, d.data())).filter((f): f is FreeStatus => !!f)),
    () => cb([]),
  );
}

// ── Ideas ───────────────────────────────────────────────────────────────────

export function subscribeIdeas(uid: string, cb: (ideas: Idea[]) => void) {
  return onSnapshot(
    query(collection(db, 'ideas'), where('audience', 'array-contains', uid)),
    (snap) => cb(snap.docs.map((d) => ideaFromDoc(d.id, d.data()))),
    () => cb([]),
  );
}

/** Post a "we should…" to my friends; I'm the first who'd go. */
export function addIdea(me: { uid: string; name: string }, text: string, audience: string[], threshold = DEFAULT_THRESHOLD) {
  return addDoc(collection(db, 'ideas'), {
    text: text.trim().slice(0, MAX_IDEA),
    createdBy: me.uid,
    createdByName: me.name.slice(0, 50) || 'A friend',
    audience: [...new Set([me.uid, ...audience])].slice(0, 1000),
    keen: [me.uid],
    threshold: Math.max(2, Math.min(10, Math.round(threshold))),
    status: 'open',
    createdAt: serverTimestamp(),
  });
}

export const setKeen = (ideaId: string, uid: string, on: boolean) =>
  updateDoc(doc(db, 'ideas', ideaId), { keen: on ? arrayUnion(uid) : arrayRemove(uid) });
export const setIdeaStatus = (ideaId: string, status: 'open' | 'archived') =>
  updateDoc(doc(db, 'ideas', ideaId), { status });
export const deleteIdea = (ideaId: string) => deleteDoc(doc(db, 'ideas', ideaId));

// ── Squads ──────────────────────────────────────────────────────────────────

export function subscribeSquads(uid: string, cb: (squads: Squad[]) => void) {
  return onSnapshot(
    query(collection(db, 'squads'), where('members', 'array-contains', uid)),
    (snap) => cb(snap.docs.map((d) => squadFromDoc(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name))),
    () => cb([]),
  );
}

export function subscribeSquad(id: string, cb: (s: Squad | null) => void) {
  return onSnapshot(doc(db, 'squads', id), (s) => cb(s.exists() ? squadFromDoc(s.id, s.data()) : null), () => cb(null));
}

export async function createSquad(uid: string, name: string, emoji: string, members: string[]): Promise<string> {
  const ref = await addDoc(collection(db, 'squads'), {
    name: name.trim().slice(0, 40),
    emoji: emoji.slice(0, 8),
    members: [...new Set([uid, ...members])].slice(0, 50),
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export const renameSquad = (id: string, name: string, emoji: string) =>
  updateDoc(doc(db, 'squads', id), { name: name.trim().slice(0, 40), emoji: emoji.slice(0, 8) });
export const addSquadMembers = (id: string, uids: string[]) => updateDoc(doc(db, 'squads', id), { members: arrayUnion(...uids) });
export const removeSquadMember = (id: string, uid: string) => updateDoc(doc(db, 'squads', id), { members: arrayRemove(uid) });
export const deleteSquad = (id: string) => deleteDoc(doc(db, 'squads', id));

// ── A squad's weekly plans ──────────────────────────────────────────────────

export function subscribeRecurring(squadId: string, cb: (rows: RecurringPlan[]) => void) {
  return onSnapshot(
    query(collection(db, 'recurringPlans'), where('squadId', '==', squadId)),
    (snap) => cb(snap.docs.map((d) => recurringFromDoc(d.id, d.data())).sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))),
    () => cb([]),
  );
}

export function addRecurring(uid: string, r: { squadId: string; title: string; location: string; requiredVotes: number; weekday: number; time: string }) {
  return addDoc(collection(db, 'recurringPlans'), {
    squadId: r.squadId,
    title: r.title.trim().slice(0, 80),
    location: r.location.trim().slice(0, 150),
    requiredVotes: Math.max(2, Math.min(50, Math.round(r.requiredVotes))),
    weekday: r.weekday,
    time: r.time,
    timeZone: deviceTimeZone(),
    leadDays: 3,
    active: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
}

export const setRecurringActive = (id: string, active: boolean) => updateDoc(doc(db, 'recurringPlans', id), { active });
export const deleteRecurring = (id: string) => deleteDoc(doc(db, 'recurringPlans', id));
