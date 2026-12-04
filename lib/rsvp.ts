// One write for "I'm in" / "Can't make it" (see rsvpCore), then the same
// confirm-on-quorum step the vote button always did.
import { arrayRemove, arrayUnion, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { rsvpOf, rsvpOps, type Rsvp, type RsvpChoice, type RsvpPlan } from './rsvpCore';

export type RsvpResult = { next: Rsvp; confirmed: boolean };

export async function setRsvp(plan: RsvpPlan & { id: string }, uid: string, choice: RsvpChoice): Promise<RsvpResult> {
  const current = rsvpOf(plan, uid);
  const ops = rsvpOps(current, choice);
  const ref = doc(db, 'plans', plan.id);
  const update: Record<string, unknown> = {};
  if (ops.votes) update.votes = ops.votes === 'add' ? arrayUnion(uid) : arrayRemove(uid);
  if (ops.declines) update.declines = ops.declines === 'add' ? arrayUnion(uid) : arrayRemove(uid);
  await updateDoc(ref, update);

  const next: Rsvp = current === choice ? 'waiting' : choice;
  if (ops.votes !== 'add') return { next, confirmed: false };
  // Re-read for the authoritative count before confirming. Everyone gets
  // "Quorum reached!" from the server, which also sends the reminders.
  const fresh = (await getDoc(ref)).data() ?? {};
  const votes: string[] = fresh.votes ?? [];
  const required: number = fresh.requiredVotes ?? plan.requiredVotes ?? 3;
  if (votes.length >= required && fresh.status !== 'confirmed') {
    await updateDoc(ref, { status: 'confirmed' });
    return { next, confirmed: true };
  }
  return { next, confirmed: false };
}

/** The fields a "leave plan" write sends: you out of the roster, your vote and your decline. */
export function leavePlanFields(uid: string) {
  return { participants: arrayRemove(uid), votes: arrayRemove(uid), declines: arrayRemove(uid) };
}
