// SOS — Firestore + live location. Pure rules live in ./sosCore.
// Design: docs/superpowers/specs/2026-10-11-sos-contacts-design.md
//
// When an alert is raised, the phone's position is written to the alert doc
// every ~5 s by an Android FOREGROUND SERVICE (expo-location + task manager), so
// it keeps going with the screen off or Quorum in the background. That doesn't
// need the "all the time" background permission — only that it's started while
// the app is open, which it is (you're holding the button). If the service
// can't start (permission, web), a normal foreground watch takes over.

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
  type DocumentData, type Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  SOS_LOCATION_INTERVAL_MS, isLiveAlert, sosLinkId,
  type SosAck, type SosAlert, type SosLink,
} from './sosCore';

export * from './sosCore';

export const SOS_TASK = 'quorum-sos-location';
const ACTIVE_KEY = '@quorum/sosActiveAlert';

let activeAlertId: string | null = null;
let foregroundWatch: Location.LocationSubscription | null = null;

async function currentAlertId(): Promise<string | null> {
  if (activeAlertId) return activeAlertId;
  activeAlertId = await AsyncStorage.getItem(ACTIVE_KEY).catch(() => null);
  return activeAlertId;
}

function writeFix(id: string, c: Location.LocationObjectCoords) {
  return updateDoc(doc(db, 'sosAlerts', id), {
    lat: c.latitude,
    lng: c.longitude,
    accuracy: c.accuracy == null ? null : Math.round(c.accuracy),
    updatedAt: serverTimestamp(),
  });
}

// Must be defined at module load (imported from app/_layout) so the OS can
// deliver locations to it. Not available on web.
if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask(SOS_TASK, async ({ data, error }) => {
      if (error) return;
      const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
      const last = locations?.[locations.length - 1];
      const id = await currentAlertId();
      if (!last || !id) return;
      await writeFix(id, last.coords).catch(() => {});
    });
  } catch {
    // Task manager unavailable (Expo Go) — the foreground watch covers it.
  }
}

async function startTracking(id: string): Promise<'background' | 'foreground' | 'none'> {
  const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: 'denied' }));
  if (status !== 'granted') return 'none';
  // First fix straight away so contacts see a pin immediately.
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    .then((p) => writeFix(id, p.coords))
    .catch(() => {});
  if (Platform.OS === 'android') {
    try {
      await Location.startLocationUpdatesAsync(SOS_TASK, {
        accuracy: Location.Accuracy.BestForNavigation,
        timeInterval: SOS_LOCATION_INTERVAL_MS,
        distanceInterval: 0,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'Quorum SOS is on',
          notificationBody: 'Your SOS contacts can see your live location. Open Quorum to end it.',
          notificationColor: '#E11D48',
          killServiceOnDestroy: false,
        },
      });
      return 'background';
    } catch {
      // fall through to a foreground watch
    }
  }
  foregroundWatch?.remove();
  foregroundWatch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: SOS_LOCATION_INTERVAL_MS, distanceInterval: 0 },
    (p) => { writeFix(id, p.coords).catch(() => {}); },
  );
  return 'foreground';
}

async function stopTracking() {
  foregroundWatch?.remove();
  foregroundWatch = null;
  if (Platform.OS === 'web') return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(SOS_TASK)) {
      await Location.stopLocationUpdatesAsync(SOS_TASK);
    }
  } catch {
    // not running
  }
}

// ── Alerts ────────────────────────────────────────────────────────────────────

/** Raise an SOS to your accepted contacts and start live tracking. */
export async function raiseSos(owner: { uid: string; name: string }, contacts: string[]) {
  if (contacts.length === 0) throw new Error('no-contacts');
  const ref = await addDoc(collection(db, 'sosAlerts'), {
    ownerId: owner.uid,
    ownerName: owner.name.slice(0, 60),
    contacts,
    status: 'active',
    startedAt: serverTimestamp(),
    lat: null,
    lng: null,
    accuracy: null,
    updatedAt: null,
    acks: {},
  });
  activeAlertId = ref.id;
  await AsyncStorage.setItem(ACTIVE_KEY, ref.id).catch(() => {});
  const tracking = await startTracking(ref.id);
  return { id: ref.id, tracking };
}

/** "I'm safe": end the alert and stop sharing. */
export async function endSos(id: string) {
  await stopTracking();
  activeAlertId = null;
  await AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {});
  await updateDoc(doc(db, 'sosAlerts', id), { status: 'resolved', resolvedAt: serverTimestamp() });
}

/** After an app restart mid-alert: make sure tracking is still running. */
export async function resumeSos(id: string) {
  activeAlertId = id;
  await AsyncStorage.setItem(ACTIVE_KEY, id).catch(() => {});
  if (Platform.OS !== 'web') {
    const running = await Location.hasStartedLocationUpdatesAsync(SOS_TASK).catch(() => false);
    if (running) return 'background' as const;
  }
  return startTracking(id);
}

export function ackSos(id: string, uid: string, ack: SosAck) {
  return updateDoc(doc(db, 'sosAlerts', id), { [`acks.${uid}`]: ack });
}

const ms = (t: unknown) => (t && typeof (t as Timestamp).toMillis === 'function' ? (t as Timestamp).toMillis() : null);

function toAlert(id: string, d: DocumentData): SosAlert {
  return {
    id,
    ownerId: d.ownerId,
    ownerName: d.ownerName,
    contacts: d.contacts ?? [],
    status: d.status,
    startedAtMs: ms(d.startedAt),
    lat: typeof d.lat === 'number' ? d.lat : null,
    lng: typeof d.lng === 'number' ? d.lng : null,
    accuracy: typeof d.accuracy === 'number' ? d.accuracy : null,
    updatedAtMs: ms(d.updatedAt),
    acks: d.acks ?? {},
  };
}

export function subscribeAlert(id: string, cb: (a: SosAlert | null) => void) {
  return onSnapshot(doc(db, 'sosAlerts', id), (s) => cb(s.exists() ? toAlert(s.id, s.data()) : null), () => cb(null));
}

/** Live alerts where I'm a contact (single array-contains → no composite index). */
export function subscribeAlertsForMe(uid: string, cb: (alerts: SosAlert[]) => void) {
  const q = query(collection(db, 'sosAlerts'), where('contacts', 'array-contains', uid));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => toAlert(d.id, d.data())).filter((a) => isLiveAlert(a))), () => cb([]));
}

/** My own alert that is still active (e.g. after a restart). */
export function subscribeMyActiveAlert(uid: string, cb: (a: SosAlert | null) => void) {
  const q = query(collection(db, 'sosAlerts'), where('ownerId', '==', uid));
  return onSnapshot(q, (s) => {
    const live = s.docs.map((d) => toAlert(d.id, d.data())).filter((a) => isLiveAlert(a));
    live.sort((a, b) => (b.startedAtMs ?? 0) - (a.startedAtMs ?? 0));
    cb(live[0] ?? null);
  }, () => cb(null));
}

// ── Contacts ──────────────────────────────────────────────────────────────────

function toLink(id: string, d: DocumentData): SosLink {
  return { id, ownerId: d.ownerId, contactId: d.contactId, ownerName: d.ownerName, contactName: d.contactName, status: d.status };
}

/** People I asked (any status). */
export function subscribeMySosContacts(uid: string, cb: (links: SosLink[]) => void) {
  const q = query(collection(db, 'sosLinks'), where('ownerId', '==', uid));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => toLink(d.id, d.data()))), () => cb([]));
}

/** People who asked me (pending and accepted). */
export function subscribeSosRequestsForMe(uid: string, cb: (links: SosLink[]) => void) {
  const q = query(collection(db, 'sosLinks'), where('contactId', '==', uid));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => toLink(d.id, d.data())).filter((l) => l.status !== 'declined')), () => cb([]));
}

export async function askSosContact(owner: { uid: string; name: string }, contact: { uid: string; name: string }) {
  const ref = doc(db, 'sosLinks', sosLinkId(owner.uid, contact.uid));
  // Asking again after a decline: only the contact may update a link, so clear
  // the old one first (a no-op when there isn't one).
  await deleteDoc(ref).catch(() => {});
  return setDoc(ref, {
    ownerId: owner.uid,
    contactId: contact.uid,
    ownerName: owner.name.slice(0, 60),
    contactName: contact.name.slice(0, 60),
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

export function answerSosRequest(linkId: string, accept: boolean) {
  return updateDoc(doc(db, 'sosLinks', linkId), {
    status: accept ? 'accepted' : 'declined',
    respondedAt: serverTimestamp(),
  });
}

/** Either side ends it (remove a contact / stop being someone's contact). */
export function removeSosLink(linkId: string) {
  return deleteDoc(doc(db, 'sosLinks', linkId));
}
