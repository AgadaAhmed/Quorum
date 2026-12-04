import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';
import { ticketFrom, ticketName, ticketPath, type Ticket } from './ticketsCore';

const col = (planId: string) => collection(db, 'plans', planId, 'tickets');

/** Tickets you can see on a plan: yours, and the ones you added for others. */
export function subscribeTickets(planId: string, uid: string, cb: (t: Ticket[]) => void) {
  const parts: Record<'for' | 'by', Ticket[]> = { for: [], by: [] };
  const emit = () => {
    const seen = new Map<string, Ticket>();
    for (const t of [...parts.for, ...parts.by]) seen.set(t.id, t);
    cb([...seen.values()]);
  };
  const listen = (key: 'for' | 'by', field: 'forUid' | 'uploadedBy') =>
    onSnapshot(
      query(col(planId), where(field, '==', uid)),
      (s) => {
        parts[key] = s.docs.map((d) => ticketFrom(d.id, d.data())).filter((t): t is Ticket => !!t);
        emit();
      },
      () => {
        parts[key] = [];
        emit();
      },
    );
  const a = listen('for', 'forUid');
  const b = listen('by', 'uploadedBy');
  return () => {
    a();
    b();
  };
}

/** Upload a ticket for someone in the plan (Storage, stamped with who added it), then list it. */
export async function addTicket(planId: string, uid: string, forUid: string, file: { uri: string; name?: string | null }, contentType: string) {
  const fileId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const path = ticketPath(planId, forUid, fileId, contentType);
  const blob = await (await fetch(file.uri)).blob();
  await uploadBytes(ref(storage, path), blob, { contentType, customMetadata: { uploadedBy: uid } });
  await addDoc(col(planId), { forUid, uploadedBy: uid, name: ticketName(file.name), path, contentType, createdAt: serverTimestamp() });
}

/** A fresh link to open the ticket (the Storage rules check it's yours first). */
export const ticketUrl = (t: Ticket) => getDownloadURL(ref(storage, t.path));

export async function removeTicket(planId: string, t: Ticket) {
  await deleteDoc(doc(col(planId), t.id));
  await deleteObject(ref(storage, t.path)).catch(() => {});
}
